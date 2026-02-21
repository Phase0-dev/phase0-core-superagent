/**
 * Token Accountant — §7 COMPLETE.
 *
 * Centralized token accounting with:
 *   - Per-category tracking (prompt, memory, tool-result, reflection, sub-agent)
 *   - Hard caps with emergency termination
 *   - Warning thresholds at 70%, 85%, 95%
 *   - Adaptive compression trigger at >85%
 *   - Persistent per-session accounting log
 *   - No module may bypass token accounting
 */

import fs from "node:fs/promises";
import path from "node:path";

// ─── Types ───────────────────────────────────────────────────────────────────

export type TokenCategory =
    | "prompt"
    | "memory_injection"
    | "tool_result"
    | "reflection"
    | "sub_agent"
    | "context_assembly"
    | "system_prompt"
    | "session_history";

export interface TokenUsageRecord {
    category: TokenCategory;
    tokens: number;
    timestamp: string;
    source?: string;
    stepIndex?: number;
}

export interface TokenBudgetStatus {
    totalBudget: number;
    totalUsed: number;
    remaining: number;
    usagePct: number;
    breakdown: Record<TokenCategory, number>;
    warningLevel: "none" | "caution" | "high" | "critical" | "exceeded";
    adaptiveCompressionActive: boolean;
    emergencyTermination: boolean;
}

export interface TokenWarning {
    level: "caution" | "high" | "critical" | "exceeded";
    threshold: number;
    currentUsage: number;
    message: string;
    timestamp: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const WARNING_THRESHOLDS = {
    caution: 0.70,
    high: 0.85,
    critical: 0.95,
    exceeded: 1.00,
} as const;

/** Approximate chars per token. */
export const CHARS_PER_TOKEN = 4;

// ─── Token Accountant ────────────────────────────────────────────────────────

export class TokenAccountant {
    private totalBudget: number;
    private contextWindowSize: number;
    private records: TokenUsageRecord[] = [];
    private breakdown: Record<TokenCategory, number>;
    private warnings: TokenWarning[] = [];
    private lastWarningLevel: string = "none";

    constructor(totalBudget: number, contextWindowSize: number) {
        this.totalBudget = totalBudget > 0 ? totalBudget : Infinity;
        this.contextWindowSize = contextWindowSize;
        this.breakdown = {
            prompt: 0,
            memory_injection: 0,
            tool_result: 0,
            reflection: 0,
            sub_agent: 0,
            context_assembly: 0,
            system_prompt: 0,
            session_history: 0,
        };
    }

    // ── Core Accounting ────────────────────────────────────────────────

    /**
     * Record token usage for a specific category.
     * Returns any newly triggered warnings.
     */
    record(category: TokenCategory, tokens: number, source?: string, stepIndex?: number): TokenWarning[] {
        if (tokens <= 0) return [];

        this.breakdown[category] += tokens;
        this.records.push({
            category,
            tokens,
            timestamp: new Date().toISOString(),
            source,
            stepIndex,
        });

        return this.checkThresholds();
    }

    /**
     * Record token usage from an LLM response.
     * Splits into prompt and completion tokens automatically.
     */
    recordLLMCall(
        promptTokens: number,
        completionTokens: number,
        source?: string,
        stepIndex?: number,
    ): TokenWarning[] {
        const warnings: TokenWarning[] = [];
        if (promptTokens > 0) {
            warnings.push(...this.record("prompt", promptTokens, source, stepIndex));
        }
        if (completionTokens > 0) {
            warnings.push(...this.record("reflection", completionTokens, source, stepIndex));
        }
        return warnings;
    }

    /**
     * Estimate token count from a string.
     */
    estimateTokens(text: string): number {
        return Math.ceil(text.length / CHARS_PER_TOKEN);
    }

    /**
     * Record a text chunk's estimated tokens.
     */
    recordText(category: TokenCategory, text: string, source?: string, stepIndex?: number): TokenWarning[] {
        return this.record(category, this.estimateTokens(text), source, stepIndex);
    }

    // ── Budget Checks ─────────────────────────────────────────────────

    /**
     * Get full budget status.
     */
    getStatus(): TokenBudgetStatus {
        const totalUsed = this.getTotalUsed();
        const remaining = Math.max(0, this.totalBudget === Infinity ? Infinity : this.totalBudget - totalUsed);
        const usagePct = this.totalBudget === Infinity ? 0 : totalUsed / this.totalBudget;

        let warningLevel: TokenBudgetStatus["warningLevel"] = "none";
        if (usagePct >= WARNING_THRESHOLDS.exceeded) warningLevel = "exceeded";
        else if (usagePct >= WARNING_THRESHOLDS.critical) warningLevel = "critical";
        else if (usagePct >= WARNING_THRESHOLDS.high) warningLevel = "high";
        else if (usagePct >= WARNING_THRESHOLDS.caution) warningLevel = "caution";

        return {
            totalBudget: this.totalBudget === Infinity ? 0 : this.totalBudget,
            totalUsed,
            remaining: remaining === Infinity ? 0 : remaining,
            usagePct: Math.round(usagePct * 100) / 100,
            breakdown: { ...this.breakdown },
            warningLevel,
            adaptiveCompressionActive: usagePct >= WARNING_THRESHOLDS.high,
            emergencyTermination: usagePct >= WARNING_THRESHOLDS.exceeded,
        };
    }

    /**
     * Get total tokens used across all categories.
     */
    getTotalUsed(): number {
        return Object.values(this.breakdown).reduce((sum, n) => sum + n, 0);
    }

    /**
     * Check if budget is exhausted (hard cap).
     */
    isExhausted(): boolean {
        if (this.totalBudget === Infinity) return false;
        return this.getTotalUsed() >= this.totalBudget;
    }

    /**
     * Check if adaptive compression should be active.
     */
    shouldCompress(): boolean {
        if (this.totalBudget === Infinity) return false;
        return (this.getTotalUsed() / this.totalBudget) >= WARNING_THRESHOLDS.high;
    }

    /**
     * Get remaining tokens in a specific dimension.
     */
    getRemainingTokens(): number {
        if (this.totalBudget === Infinity) return Infinity;
        return Math.max(0, this.totalBudget - this.getTotalUsed());
    }

    /**
     * Get remaining fraction (0-1).
     */
    getRemainingFraction(): number {
        if (this.totalBudget === Infinity) return 1;
        return Math.max(0, 1 - this.getTotalUsed() / this.totalBudget);
    }

    /**
     * Hard pre-check: can we afford N more tokens?
     */
    canAfford(tokens: number): boolean {
        if (this.totalBudget === Infinity) return true;
        return (this.getTotalUsed() + tokens) <= this.totalBudget;
    }

    /**
     * Reserve tokens for a sub-agent.
     * Returns the allocated budget (capped to remaining).
     */
    reserveForSubAgent(requestedBudget: number): number {
        const remaining = this.getRemainingTokens();
        if (remaining === Infinity) return requestedBudget;
        return Math.min(requestedBudget, Math.floor(remaining * 0.5)); // Sub-agent gets at most 50% of remaining
    }

    // ── Threshold Checks ──────────────────────────────────────────────

    private checkThresholds(): TokenWarning[] {
        if (this.totalBudget === Infinity) return [];

        const usagePct = this.getTotalUsed() / this.totalBudget;
        const newWarnings: TokenWarning[] = [];

        for (const [level, threshold] of Object.entries(WARNING_THRESHOLDS) as [keyof typeof WARNING_THRESHOLDS, number][]) {
            if (usagePct >= threshold && this.lastWarningLevel !== level) {
                const warning: TokenWarning = {
                    level,
                    threshold,
                    currentUsage: Math.round(usagePct * 100),
                    message: this.getWarningMessage(level, usagePct),
                    timestamp: new Date().toISOString(),
                };
                newWarnings.push(warning);
                this.warnings.push(warning);
                this.lastWarningLevel = level;
            }
        }

        return newWarnings;
    }

    private getWarningMessage(level: string, usagePct: number): string {
        const pct = Math.round(usagePct * 100);
        switch (level) {
            case "caution":
                return `Token usage at ${pct}%. Consider reducing output verbosity.`;
            case "high":
                return `Token usage at ${pct}%. Adaptive compression activated. Tool results will be truncated.`;
            case "critical":
                return `Token usage at ${pct}%! Approaching hard limit. Only essential operations allowed.`;
            case "exceeded":
                return `Token budget EXCEEDED at ${pct}%. Emergency termination required.`;
            default:
                return `Token usage at ${pct}%.`;
        }
    }

    // ── Timeline & Observability ──────────────────────────────────────

    /**
     * Get full usage timeline (for debugging).
     */
    getTimeline(): TokenUsageRecord[] {
        return [...this.records];
    }

    /**
     * Get all triggered warnings.
     */
    getWarnings(): TokenWarning[] {
        return [...this.warnings];
    }

    /**
     * Get a human-readable summary.
     */
    getSummary(): string {
        const status = this.getStatus();
        const lines: string[] = [
            `Token Budget: ${status.totalBudget || "unlimited"}`,
            `Total Used: ${status.totalUsed}`,
            `Remaining: ${status.remaining || "unlimited"}`,
            `Usage: ${Math.round(status.usagePct * 100)}%`,
            `Warning Level: ${status.warningLevel}`,
            "",
            "Breakdown:",
        ];
        for (const [cat, count] of Object.entries(status.breakdown)) {
            if (count > 0) {
                lines.push(`  ${cat}: ${count} tokens`);
            }
        }
        return lines.join("\n");
    }

    /**
     * Persist accounting log to disk.
     */
    async persistLog(projectRoot: string, runId: string): Promise<void> {
        const logDir = path.join(projectRoot, ".phasezero", "logs");
        await fs.mkdir(logDir, { recursive: true });

        const logEntry = {
            runId,
            timestamp: new Date().toISOString(),
            status: this.getStatus(),
            timeline: this.records,
            warnings: this.warnings,
        };

        const logFile = path.join(logDir, "token-accounting.jsonl");
        await fs.appendFile(logFile, JSON.stringify(logEntry) + "\n", "utf-8");
    }

    /**
     * Reset for a new run.
     */
    reset(): void {
        this.records = [];
        this.warnings = [];
        this.lastWarningLevel = "none";
        this.breakdown = {
            prompt: 0,
            memory_injection: 0,
            tool_result: 0,
            reflection: 0,
            sub_agent: 0,
            context_assembly: 0,
            system_prompt: 0,
            session_history: 0,
        };
    }
}
