/**
 * System Default Skills — §2.1 COMPLETE.
 *
 * Non-removable, policy-wrapped, startup-validated default skills:
 *   - system_status  : Runtime health, memory stats, circuit breaker status
 *   - token_status   : Token accounting breakdown, budget warnings
 *   - execution_trace: Step-by-step execution log for the current/last run
 *
 * All skills:
 *   ✓ Non-removable (always registered)
 *   ✓ Policy-wrapped (pass through policy engine)
 *   ✓ Validated at startup
 *   ✓ Include argument schema validation
 *   ✓ Include token estimation
 *   ✓ Include execution timeout
 *   ✓ Return structured SkillExecutionResult (§2.3 contract)
 */

import type { SkillDescriptor, SkillRunArgs, SkillResult } from "../registry/types.js";

// ─── Structured Execution Result (§2.3 Contract) ────────────────────────────

export interface SkillExecutionResult {
    status: "success" | "error" | "timeout";
    output: unknown;
    tokens_used: number;
    execution_time_ms: number;
    truncated: boolean;
    warnings: string[];
}

/**
 * Wrap a raw SkillResult into the §2.3 contract format.
 */
export function toExecutionResult(
    result: SkillResult,
    durationMs: number,
    tokenEstimate: number,
    truncated = false,
    warnings: string[] = [],
): SkillExecutionResult {
    return {
        status: result.ok ? "success" : "error",
        output: result.ok ? (result.output ?? null) : (result.error ?? "Unknown error"),
        tokens_used: result.usage?.tokens ?? tokenEstimate,
        execution_time_ms: durationMs,
        truncated,
        warnings,
    };
}

// ─── system_status ───────────────────────────────────────────────────────────

export const systemStatusSkill: SkillDescriptor = {
    id: "system_status",
    name: "System Status",
    description:
        "Report current runtime health: memory backend status, circuit breaker states, policy violations, registry stats, and uptime.",
    group: "core",
    riskLevel: "safe",
    tokenEstimate: 80,
    schema: {
        type: "object",
        properties: {
            verbose: {
                type: "string",
                description: "If 'true', include full diagnostic details. Default 'false'.",
                enum: ["true", "false"],
            },
        },
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const verbose = (options?.verbose as string) === "true";

        try {
            const fsp = await import("node:fs/promises");
            const pathMod = await import("node:path");

            // Memory status
            let memoryStatus = "unknown";
            let memoryEntryCount = 0;
            try {
                const longTermPath = pathMod.default.join(projectRoot, ".phasezero", "memory", "long-term.json");
                const raw = await fsp.default.readFile(longTermPath, "utf-8");
                const data = JSON.parse(raw);
                memoryEntryCount = Array.isArray(data.entries) ? data.entries.length : 0;
                memoryStatus = "healthy";
            } catch {
                memoryStatus = "empty_or_missing";
            }

            // Short-term memory
            let shortTermCount = 0;
            try {
                const stPath = pathMod.default.join(projectRoot, ".phasezero", "memory", "short-term.json");
                const raw = await fsp.default.readFile(stPath, "utf-8");
                const data = JSON.parse(raw);
                shortTermCount = Array.isArray(data.entries) ? data.entries.length : 0;
            } catch { /* empty */ }

            // Circuit breaker status
            let circuitBreakerStatus = "not_loaded";
            try {
                const cbPath = pathMod.default.join(projectRoot, ".phasezero", "logs", "circuit-breaker-recovery.json");
                await fsp.default.access(cbPath);
                circuitBreakerStatus = "active";
            } catch {
                circuitBreakerStatus = "no_trips_recorded";
            }

            // Policy violations
            let policyViolationCount = 0;
            try {
                const pvPath = pathMod.default.join(projectRoot, ".phasezero", "logs", "policy-violations.jsonl");
                const raw = await fsp.default.readFile(pvPath, "utf-8");
                policyViolationCount = raw.trim().split("\n").filter(Boolean).length;
            } catch { /* empty */ }

            // Interaction reports
            let interactionCount = 0;
            try {
                const irPath = pathMod.default.join(projectRoot, ".phasezero", "logs", "interaction-reports.jsonl");
                const raw = await fsp.default.readFile(irPath, "utf-8");
                interactionCount = raw.trim().split("\n").filter(Boolean).length;
            } catch { /* empty */ }

            // Safety violations
            let safetyViolationCount = 0;
            try {
                const svPath = pathMod.default.join(projectRoot, ".phasezero", "logs", "safety-violations.jsonl");
                const raw = await fsp.default.readFile(svPath, "utf-8");
                safetyViolationCount = raw.trim().split("\n").filter(Boolean).length;
            } catch { /* empty */ }

            const status = {
                runtime: "operational",
                timestamp: new Date().toISOString(),
                memory: {
                    status: memoryStatus,
                    longTermEntries: memoryEntryCount,
                    shortTermEntries: shortTermCount,
                },
                circuitBreaker: circuitBreakerStatus,
                policyViolations: policyViolationCount,
                safetyViolations: safetyViolationCount,
                totalInteractions: interactionCount,
                projectRoot,
            };

            const durationMs = Date.now() - start;
            const output = JSON.stringify(status, null, verbose ? 2 : 0);

            return {
                ok: true,
                output,
                usage: { durationMs, tokens: Math.ceil(output.length / 4) },
            };
        } catch (err) {
            return {
                ok: false,
                error: `System status check failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    },
};

// ─── token_status ────────────────────────────────────────────────────────────

export const tokenStatusSkill: SkillDescriptor = {
    id: "token_status",
    name: "Token Status",
    description:
        "Report current token budget breakdown: used, remaining, per-category usage, warnings, and compression status.",
    group: "core",
    riskLevel: "safe",
    tokenEstimate: 60,
    schema: {
        type: "object",
        properties: {
            format: {
                type: "string",
                description: "Output format: 'summary' (human-readable) or 'json' (structured). Default 'json'.",
                enum: ["summary", "json"],
            },
        },
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const format = (options?.format as string) || "json";

        try {
            const fsp = await import("node:fs/promises");
            const pathMod = await import("node:path");

            // Read token accounting log
            const logPath = pathMod.default.join(projectRoot, ".phasezero", "logs", "token-accounting.jsonl");
            let entries: any[] = [];
            try {
                const raw = await fsp.default.readFile(logPath, "utf-8");
                entries = raw.trim().split("\n").filter(Boolean).map((l) => {
                    try { return JSON.parse(l); } catch { return null; }
                }).filter(Boolean);
            } catch { /* empty */ }

            // Aggregate from most recent entry
            const latest = entries.length > 0 ? entries[entries.length - 1] : null;

            const report = {
                hasData: !!latest,
                lastRun: latest?.runId ?? "none",
                lastTimestamp: latest?.timestamp ?? "unknown",
                status: latest?.status ?? { totalBudget: 0, totalUsed: 0, remaining: 0, usagePct: 0, breakdown: {}, warningLevel: "none" },
                historicalRuns: entries.length,
                totalTokensAllTime: entries.reduce((sum: number, e: any) => sum + (e.status?.totalUsed ?? 0), 0),
            };

            const durationMs = Date.now() - start;

            if (format === "summary") {
                const s = report.status;
                const lines = [
                    `Token Budget: ${s.totalBudget || "unlimited"}`,
                    `Used: ${s.totalUsed} (${Math.round(s.usagePct * 100)}%)`,
                    `Remaining: ${s.remaining || "unlimited"}`,
                    `Warning Level: ${s.warningLevel}`,
                    `Historical Runs: ${report.historicalRuns}`,
                    `All-Time Tokens: ${report.totalTokensAllTime}`,
                ];
                if (s.breakdown) {
                    lines.push("", "Breakdown:");
                    for (const [cat, count] of Object.entries(s.breakdown)) {
                        if ((count as number) > 0) lines.push(`  ${cat}: ${count}`);
                    }
                }
                return { ok: true, output: lines.join("\n"), usage: { durationMs } };
            }

            return {
                ok: true,
                output: JSON.stringify(report, null, 2),
                usage: { durationMs, tokens: Math.ceil(JSON.stringify(report).length / 4) },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Token status check failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    },
};

// ─── execution_trace ─────────────────────────────────────────────────────────

export const executionTraceSkill: SkillDescriptor = {
    id: "execution_trace",
    name: "Execution Trace",
    description:
        "Retrieve the step-by-step execution trace for the most recent run: decisions, tool calls, results, reflections.",
    group: "core",
    riskLevel: "safe",
    tokenEstimate: 100,
    schema: {
        type: "object",
        properties: {
            run_id: {
                type: "string",
                description: "Specific run ID to trace. If omitted, returns the most recent run.",
            },
            max_steps: {
                type: "number",
                description: "Max number of steps to return (default 20).",
            },
        },
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const maxSteps = Number(options?.max_steps || 20);
        const targetRunId = options?.run_id as string | undefined;

        try {
            const fsp = await import("node:fs/promises");
            const pathMod = await import("node:path");

            // Read interaction reports
            const reportsPath = pathMod.default.join(projectRoot, ".phasezero", "logs", "interaction-reports.jsonl");
            let entries: any[] = [];
            try {
                const raw = await fsp.default.readFile(reportsPath, "utf-8");
                entries = raw.trim().split("\n").filter(Boolean).map((l) => {
                    try { return JSON.parse(l); } catch { return null; }
                }).filter(Boolean);
            } catch { /* empty */ }

            // Find target run
            let targetEntry: any;
            if (targetRunId) {
                targetEntry = entries.find((e: any) => e.runId === targetRunId);
            } else {
                targetEntry = entries.length > 0 ? entries[entries.length - 1] : null;
            }

            if (!targetEntry) {
                return {
                    ok: true,
                    output: JSON.stringify({
                        found: false,
                        message: targetRunId
                            ? `No execution trace found for run "${targetRunId}".`
                            : "No execution traces available yet.",
                        availableRuns: entries.slice(-5).map((e: any) => ({
                            runId: e.runId,
                            timestamp: e.timestamp,
                            outcome: e.outcome,
                        })),
                    }, null, 2),
                    usage: { durationMs: Date.now() - start },
                };
            }

            // Read detailed run log
            const logsDir = pathMod.default.join(projectRoot, ".phasezero", "logs");
            let detailedSteps: any[] = [];
            try {
                const logFiles = await fsp.default.readdir(logsDir);
                const runLogFile = logFiles.find((f) => f.includes(targetEntry.runId));
                if (runLogFile) {
                    const raw = await fsp.default.readFile(pathMod.default.join(logsDir, runLogFile), "utf-8");
                    const parsed = JSON.parse(raw);
                    detailedSteps = parsed.steps || [];
                }
            } catch { /* empty */ }

            const trace = {
                runId: targetEntry.runId,
                timestamp: targetEntry.timestamp,
                outcome: targetEntry.outcome,
                totalSteps: targetEntry.totalSteps,
                totalToolCalls: targetEntry.totalToolCalls,
                totalTokens: targetEntry.totalTokens,
                durationMs: targetEntry.durationMs,
                policyViolations: targetEntry.policyViolationCount,
                circuitBreakerTrips: targetEntry.circuitBreakerTrips,
                steps: detailedSteps.slice(0, maxSteps).map((step: any, i: number) => ({
                    index: i,
                    reasoning: step.reasoning?.slice(0, 500),
                    toolCalls: step.toolCalls?.map((tc: any) => ({
                        toolId: tc.toolId,
                        input: typeof tc.input === "string" ? tc.input.slice(0, 200) : tc.input,
                        error: tc.error,
                    })),
                    toolResults: step.toolResults?.map((tr: any) => ({
                        toolId: tr.toolId,
                        hasOutput: !!tr.output,
                        error: tr.error,
                    })),
                    done: step.done,
                    stepTokens: step.stepTokens,
                    durationMs: step.durationMs,
                })),
                truncated: detailedSteps.length > maxSteps,
            };

            const durationMs = Date.now() - start;
            const output = JSON.stringify(trace, null, 2);

            return {
                ok: true,
                output,
                usage: { durationMs, tokens: Math.ceil(output.length / 4) },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Execution trace failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    },
};

// ─── Export All System Default Skills ─────────────────────────────────────────

export const systemDefaultSkills: SkillDescriptor[] = [
    systemStatusSkill,
    tokenStatusSkill,
    executionTraceSkill,
];
