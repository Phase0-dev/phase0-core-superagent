/**
 * Safety Rules Enforcement — §9.
 *
 * Non-negotiable runtime assertions:
 *   1. No subsystem may bypass token enforcement
 *   2. No tool may write memory without policy validation
 *   3. No sub-agent may exceed depth limit
 *   4. No memory injection may exceed defined budget
 *   5. No reflection may exceed max verbosity threshold
 *
 * These are runtime guards, not optional policies.
 * Violations are logged and force-terminate the offending operation.
 */

import fs from "node:fs/promises";
import path from "node:path";

// ─── Safety Violation ────────────────────────────────────────────────────────

export interface SafetyViolation {
    timestamp: string;
    rule: string;
    description: string;
    context: Record<string, unknown>;
    severity: "warning" | "critical" | "fatal";
}

const SAFETY_LOG_FILE = "safety-violations.jsonl";

async function logSafetyViolation(
    projectRoot: string,
    violation: SafetyViolation,
): Promise<void> {
    try {
        const dir = path.join(projectRoot, ".phasezero", "logs");
        await fs.mkdir(dir, { recursive: true });
        const p = path.join(dir, SAFETY_LOG_FILE);
        await fs.appendFile(p, JSON.stringify(violation) + "\n", "utf-8");
    } catch {
        // Even logging failure is non-fatal, but console.error as last resort
        console.error("[SAFETY] Failed to log violation:", violation);
    }
}

export async function readSafetyViolations(
    projectRoot: string,
    maxEntries = 50,
): Promise<SafetyViolation[]> {
    try {
        const p = path.join(projectRoot, ".phasezero", "logs", SAFETY_LOG_FILE);
        const raw = await fs.readFile(p, "utf-8");
        return raw
            .split("\n")
            .filter(Boolean)
            .slice(-maxEntries)
            .map((l) => {
                try { return JSON.parse(l) as SafetyViolation; } catch { return null; }
            })
            .filter(Boolean) as SafetyViolation[];
    } catch {
        return [];
    }
}

// ─── Rule 1: Token Enforcement ───────────────────────────────────────────────

/**
 * Assert that token usage has not exceeded the budget.
 * Returns true if within budget, false if violated (and logs).
 */
export function assertTokenBudget(
    projectRoot: string,
    tokensUsed: number,
    tokenBudget: number,
    subsystem: string,
): boolean {
    if (tokenBudget <= 0) return true; // Unlimited
    if (tokensUsed <= tokenBudget) return true;

    const violation: SafetyViolation = {
        timestamp: new Date().toISOString(),
        rule: "RULE_1_TOKEN_ENFORCEMENT",
        description: `Token budget exceeded by "${subsystem}": ${tokensUsed}/${tokenBudget}`,
        context: { tokensUsed, tokenBudget, subsystem },
        severity: "critical",
    };

    console.error(`[SAFETY] ${violation.description}`);
    logSafetyViolation(projectRoot, violation).catch(() => { });
    return false;
}

// ─── Rule 2: Memory Write Policy Validation ──────────────────────────────────

/**
 * Assert that memory write was policy-validated.
 * Call this BEFORE any memory write operation.
 */
export function assertMemoryWritePolicy(
    projectRoot: string,
    policyValidated: boolean,
    memoryId: string,
    content: string,
): boolean {
    if (policyValidated) return true;

    const violation: SafetyViolation = {
        timestamp: new Date().toISOString(),
        rule: "RULE_2_MEMORY_WRITE_POLICY",
        description: `Memory write attempted without policy validation. ID: ${memoryId}`,
        context: { memoryId, contentPreview: content.slice(0, 200) },
        severity: "critical",
    };

    console.error(`[SAFETY] ${violation.description}`);
    logSafetyViolation(projectRoot, violation).catch(() => { });
    return false;
}

// ─── Rule 3: Sub-Agent Depth Limit ───────────────────────────────────────────

/**
 * Assert that sub-agent depth has not exceeded the limit.
 */
export function assertSubAgentDepth(
    projectRoot: string,
    currentDepth: number,
    maxDepth: number,
): boolean {
    if (currentDepth <= maxDepth) return true;

    const violation: SafetyViolation = {
        timestamp: new Date().toISOString(),
        rule: "RULE_3_SUB_AGENT_DEPTH",
        description: `Sub-agent depth exceeded: ${currentDepth}/${maxDepth}`,
        context: { currentDepth, maxDepth },
        severity: "fatal",
    };

    console.error(`[SAFETY] ${violation.description}`);
    logSafetyViolation(projectRoot, violation).catch(() => { });
    return false;
}

// ─── Rule 4: Memory Injection Budget ─────────────────────────────────────────

/**
 * Assert that memory injection does not exceed the defined budget.
 * @param injectionChars - Characters of memory being injected
 * @param contextWindowChars - Total context window in characters
 * @param maxPct - Maximum percentage allowed (default 30)
 */
export function assertMemoryInjectionBudget(
    projectRoot: string,
    injectionChars: number,
    contextWindowChars: number,
    maxPct = 30,
): boolean {
    if (contextWindowChars <= 0) return true;
    const pct = (injectionChars / contextWindowChars) * 100;
    if (pct <= maxPct) return true;

    const violation: SafetyViolation = {
        timestamp: new Date().toISOString(),
        rule: "RULE_4_MEMORY_INJECTION_BUDGET",
        description: `Memory injection exceeds budget: ${pct.toFixed(1)}% > ${maxPct}% of context window`,
        context: { injectionChars, contextWindowChars, actualPct: pct, maxPct },
        severity: "warning",
    };

    console.error(`[SAFETY] ${violation.description}`);
    logSafetyViolation(projectRoot, violation).catch(() => { });
    return false;
}

// ─── Rule 5: Reflection Verbosity ────────────────────────────────────────────

/**
 * Assert that reflection output does not exceed the verbosity threshold.
 * Returns the (possibly truncated) reflection text.
 */
export function assertReflectionVerbosity(
    projectRoot: string,
    reflection: string,
    maxChars = 4000,
): string {
    if (reflection.length <= maxChars) return reflection;

    const violation: SafetyViolation = {
        timestamp: new Date().toISOString(),
        rule: "RULE_5_REFLECTION_VERBOSITY",
        description: `Reflection exceeds verbosity threshold: ${reflection.length}/${maxChars} chars. Truncated.`,
        context: { actualChars: reflection.length, maxChars },
        severity: "warning",
    };

    console.error(`[SAFETY] ${violation.description}`);
    logSafetyViolation(projectRoot, violation).catch(() => { });

    // Truncate and mark
    return (
        reflection.slice(0, maxChars) +
        "\n\n[... reflection truncated to enforce verbosity limit ...]"
    );
}

// ─── Composite Safety Check ──────────────────────────────────────────────────

export interface SafetyCheckOptions {
    projectRoot: string;
    tokensUsed?: number;
    tokenBudget?: number;
    subsystem?: string;
    subAgentDepth?: number;
    maxSubAgentDepth?: number;
    memoryInjectionChars?: number;
    contextWindowChars?: number;
    maxMemoryInjectionPct?: number;
}

/**
 * Run all applicable safety checks in one call.
 * Returns a list of violated rules.
 */
export function runSafetyChecks(opts: SafetyCheckOptions): string[] {
    const violations: string[] = [];

    // Rule 1
    if (
        opts.tokensUsed !== undefined &&
        opts.tokenBudget !== undefined &&
        opts.tokenBudget > 0
    ) {
        if (
            !assertTokenBudget(
                opts.projectRoot,
                opts.tokensUsed,
                opts.tokenBudget,
                opts.subsystem || "unknown",
            )
        ) {
            violations.push("RULE_1_TOKEN_ENFORCEMENT");
        }
    }

    // Rule 3
    if (
        opts.subAgentDepth !== undefined &&
        opts.maxSubAgentDepth !== undefined
    ) {
        if (
            !assertSubAgentDepth(
                opts.projectRoot,
                opts.subAgentDepth,
                opts.maxSubAgentDepth,
            )
        ) {
            violations.push("RULE_3_SUB_AGENT_DEPTH");
        }
    }

    // Rule 4
    if (
        opts.memoryInjectionChars !== undefined &&
        opts.contextWindowChars !== undefined
    ) {
        if (
            !assertMemoryInjectionBudget(
                opts.projectRoot,
                opts.memoryInjectionChars,
                opts.contextWindowChars,
                opts.maxMemoryInjectionPct,
            )
        ) {
            violations.push("RULE_4_MEMORY_INJECTION_BUDGET");
        }
    }

    return violations;
}
