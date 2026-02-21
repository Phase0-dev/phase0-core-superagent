/**
 * Execution Trace Logger — §10 COMPLETE (Observability & Debugging).
 *
 * Implements:
 *   - Execution trace logs (step-by-step decision recording)
 *   - Tool call log with input/output/timing
 *   - Memory injection log (what was injected, tokens)
 *   - Policy decision log (allow/deny with reasons)
 *   - Sub-agent registry log (spawn/kill/complete)
 *   - Token usage timeline (per-step breakdown)
 *   - Read-only debug mode for developers
 *
 * All logs are append-only JSONL for auditability.
 */

import fs from "node:fs/promises";
import path from "node:path";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface TraceEntry {
    timestamp: string;
    runId: string;
    stepIndex: number;
    type: TraceEntryType;
    data: Record<string, unknown>;
}

export type TraceEntryType =
    | "step_start"
    | "step_decision"
    | "tool_call_start"
    | "tool_call_result"
    | "tool_call_error"
    | "tool_call_timeout"
    | "tool_call_circuit_open"
    | "policy_check"
    | "policy_violation"
    | "memory_injection"
    | "memory_write"
    | "memory_retrieval"
    | "context_assembly"
    | "context_compression"
    | "hook_execution"
    | "permission_decision"
    | "reflection_start"
    | "reflection_result"
    | "sub_agent_spawn"
    | "sub_agent_result"
    | "sub_agent_kill"
    | "token_update"
    | "token_warning"
    | "budget_check"
    | "loop_detection"
    | "safety_check"
    | "error"
    | "completion";

// ─── Execution Trace Logger ──────────────────────────────────────────────────

export class ExecutionTraceLogger {
    private projectRoot: string;
    private runId: string;
    private entries: TraceEntry[] = [];
    private logPath: string;
    private flushInterval: ReturnType<typeof setInterval> | null = null;
    private pendingFlush: TraceEntry[] = [];

    constructor(projectRoot: string, runId: string) {
        this.projectRoot = projectRoot;
        this.runId = runId;
        this.logPath = path.join(projectRoot, ".phasezero", "logs", "execution-traces.jsonl");
    }

    // ── Core Logging ──────────────────────────────────────────────────

    /**
     * Log a trace entry. Non-blocking; entries are buffered for batch flush.
     */
    log(stepIndex: number, type: TraceEntryType, data: Record<string, unknown>): void {
        const entry: TraceEntry = {
            timestamp: new Date().toISOString(),
            runId: this.runId,
            stepIndex,
            type,
            data,
        };
        this.entries.push(entry);
        this.pendingFlush.push(entry);
    }

    // ── Convenience Methods ───────────────────────────────────────────

    logStepStart(stepIndex: number, prompt: string): void {
        this.log(stepIndex, "step_start", {
            promptPreview: prompt.slice(0, 300),
            promptLength: prompt.length,
        });
    }

    logStepDecision(
        stepIndex: number,
        decision: {
            done: boolean;
            toolCalls: Array<{ toolId: string; justification?: string }>;
            reasoning?: string;
            tokenUsage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
        },
    ): void {
        this.log(stepIndex, "step_decision", {
            done: decision.done,
            toolCallCount: decision.toolCalls.length,
            toolIds: decision.toolCalls.map((tc) => tc.toolId),
            reasoningPreview: decision.reasoning?.slice(0, 300),
            tokenUsage: decision.tokenUsage,
        });
    }

    logToolCallStart(stepIndex: number, toolId: string, inputPreview: string): void {
        this.log(stepIndex, "tool_call_start", {
            toolId,
            inputPreview: inputPreview.slice(0, 200),
        });
    }

    logToolCallResult(
        stepIndex: number,
        toolId: string,
        ok: boolean,
        durationMs: number,
        outputSize?: number,
        error?: string,
    ): void {
        this.log(stepIndex, ok ? "tool_call_result" : "tool_call_error", {
            toolId,
            ok,
            durationMs,
            outputSize,
            error,
        });
    }

    logToolCallTimeout(stepIndex: number, toolId: string, timeoutMs: number): void {
        this.log(stepIndex, "tool_call_timeout", { toolId, timeoutMs });
    }

    logCircuitOpen(stepIndex: number, toolId: string, reason: string): void {
        this.log(stepIndex, "tool_call_circuit_open", { toolId, reason });
    }

    logPolicyCheck(
        stepIndex: number,
        stage: string,
        target: string,
        action: string,
        reason?: string,
    ): void {
        const type: TraceEntryType = action === "deny" ? "policy_violation" : "policy_check";
        this.log(stepIndex, type, { stage, target, action, reason });
    }

    logMemoryInjection(stepIndex: number, entryCount: number, tokenEstimate: number): void {
        this.log(stepIndex, "memory_injection", { entryCount, tokenEstimate });
    }

    logMemoryRetrieval(stepIndex: number, query: string, count: number, maxScore?: number): void {
        this.log(stepIndex, "memory_retrieval", { query, count, maxScore });
    }

    logMemoryWrite(stepIndex: number, content: string, tags: string[]): void {
        this.log(stepIndex, "memory_write", {
            contentPreview: content.slice(0, 200),
            contentLength: content.length,
            tags,
        });
    }

    logHookExecution(stepIndex: number, results: unknown): void {
        this.log(stepIndex, "hook_execution", { results });
    }

    logPermissionDecision(stepIndex: number, toolId: string, decision: 'allow' | 'deny', mode: string, reason?: string): void {
        this.log(stepIndex, "permission_decision", { toolId, decision, mode, reason });
    }

    logContextAssembly(stepIndex: number, totalChunks: number, totalTokens: number, truncated: boolean): void {
        this.log(stepIndex, "context_assembly", { totalChunks, totalTokens, truncated });
    }

    logContextCompression(stepIndex: number, beforeChars: number, afterChars: number, strategy: string): void {
        this.log(stepIndex, "context_compression", {
            beforeChars,
            afterChars,
            compressionRatio: Math.round((afterChars / beforeChars) * 100),
            strategy,
        });
    }

    logReflection(
        stepIndex: number,
        goalCompleted: boolean,
        confidence: number,
        summaryPreview: string,
    ): void {
        this.log(stepIndex, "reflection_result", {
            goalCompleted,
            confidence,
            summaryPreview: summaryPreview.slice(0, 300),
        });
    }

    logSubAgentSpawn(stepIndex: number, agentId: string, role: string, task: string): void {
        this.log(stepIndex, "sub_agent_spawn", {
            agentId,
            role,
            taskPreview: task.slice(0, 200),
        });
    }

    logSubAgentResult(stepIndex: number, agentId: string, ok: boolean, tokensUsed: number): void {
        this.log(stepIndex, "sub_agent_result", { agentId, ok, tokensUsed });
    }

    logSubAgentKill(stepIndex: number, agentId: string): void {
        this.log(stepIndex, "sub_agent_kill", { agentId });
    }

    logTokenUpdate(
        stepIndex: number,
        totalUsed: number,
        totalBudget: number,
        breakdown: Record<string, number>,
    ): void {
        this.log(stepIndex, "token_update", {
            totalUsed,
            totalBudget,
            usagePct: totalBudget > 0 ? Math.round((totalUsed / totalBudget) * 100) : 0,
            breakdown,
        });
    }

    logTokenWarning(stepIndex: number, level: string, message: string): void {
        this.log(stepIndex, "token_warning", { level, message });
    }

    logLoopDetection(stepIndex: number, detectorName: string, severity: string, details: string): void {
        this.log(stepIndex, "loop_detection", { detectorName, severity, details });
    }

    logSafetyCheck(stepIndex: number, rule: string, passed: boolean, detail?: string): void {
        this.log(stepIndex, "safety_check", { rule, passed, detail });
    }

    logError(stepIndex: number, error: string, subsystem?: string): void {
        this.log(stepIndex, "error", { error, subsystem });
    }

    logCompletion(
        stepIndex: number,
        ok: boolean,
        totalSteps: number,
        totalTokens: number,
        totalToolCalls: number,
        durationMs: number,
    ): void {
        this.log(stepIndex, "completion", {
            ok,
            totalSteps,
            totalTokens,
            totalToolCalls,
            durationMs,
        });
    }

    // ── Persistence ───────────────────────────────────────────────────

    /**
     * Flush all pending entries to disk.
     */
    async flush(): Promise<void> {
        if (this.pendingFlush.length === 0) return;

        const toFlush = [...this.pendingFlush];
        this.pendingFlush = [];

        try {
            const dir = path.dirname(this.logPath);
            await fs.mkdir(dir, { recursive: true });

            const lines = toFlush.map((e) => JSON.stringify(e)).join("\n") + "\n";
            await fs.appendFile(this.logPath, lines, "utf-8");
        } catch (err) {
            // Re-add entries on failure so they aren't lost
            this.pendingFlush.unshift(...toFlush);
            console.error(`[TraceLogger] Flush failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    /**
     * Flush and finalize — call at end of run.
     */
    async finalize(): Promise<void> {
        if (this.flushInterval) {
            clearInterval(this.flushInterval);
            this.flushInterval = null;
        }
        await this.flush();
    }

    // ── Read-Only Debug Mode ──────────────────────────────────────────

    /**
     * Get all entries for this run (in-memory).
     */
    getEntries(): TraceEntry[] {
        return [...this.entries];
    }

    /**
     * Get entries filtered by type.
     */
    getEntriesByType(type: TraceEntryType): TraceEntry[] {
        return this.entries.filter((e) => e.type === type);
    }

    /**
     * Get a human-readable summary of the trace.
     */
    getSummary(): string {
        const typeCounts = new Map<string, number>();
        for (const e of this.entries) {
            typeCounts.set(e.type, (typeCounts.get(e.type) ?? 0) + 1);
        }

        const lines = [
            `Run ID: ${this.runId}`,
            `Total Entries: ${this.entries.length}`,
            "",
            "Entry Types:",
        ];
        for (const [type, count] of [...typeCounts.entries()].sort((a, b) => b[1] - a[1])) {
            lines.push(`  ${type}: ${count}`);
        }

        // Find errors
        const errors = this.entries.filter((e) => e.type === "error" || e.type === "tool_call_error");
        if (errors.length > 0) {
            lines.push("", "Errors:");
            for (const err of errors.slice(0, 5)) {
                lines.push(`  [Step ${err.stepIndex}] ${err.data.error || err.data.toolId || "unknown"}`);
            }
        }

        // Find policy violations
        const violations = this.entries.filter((e) => e.type === "policy_violation");
        if (violations.length > 0) {
            lines.push("", "Policy Violations:");
            for (const v of violations) {
                lines.push(`  [Step ${v.stepIndex}] ${v.data.target}: ${v.data.reason}`);
            }
        }

        return lines.join("\n");
    }
}

// ─── Static Helpers ──────────────────────────────────────────────────────────

/**
 * Read execution traces for a specific run from disk.
 */
export async function readRunTrace(projectRoot: string, runId: string): Promise<TraceEntry[]> {
    const logPath = path.join(projectRoot, ".phasezero", "logs", "execution-traces.jsonl");
    try {
        const raw = await fs.readFile(logPath, "utf-8");
        return raw
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((line) => {
                try { return JSON.parse(line) as TraceEntry; }
                catch { return null; }
            })
            .filter((e): e is TraceEntry => e !== null && e.runId === runId);
    } catch {
        return [];
    }
}

/**
 * Read all execution traces (most recent first, limited).
 */
export async function readRecentTraces(projectRoot: string, limit = 100): Promise<TraceEntry[]> {
    const logPath = path.join(projectRoot, ".phasezero", "logs", "execution-traces.jsonl");
    try {
        const raw = await fs.readFile(logPath, "utf-8");
        const lines = raw.trim().split("\n").filter(Boolean);
        // Take last N lines
        const recent = lines.slice(-limit);
        return recent.map((line) => {
            try { return JSON.parse(line) as TraceEntry; }
            catch { return null; }
        }).filter((e): e is TraceEntry => e !== null);
    } catch {
        return [];
    }
}
