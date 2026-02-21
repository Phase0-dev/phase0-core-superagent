/**
 * Persistent Registries — §6.
 *
 * Unified registry system for:
 *   - Active sub-agents
 *   - Historical sub-agent runs
 *   - Tool call logs (extends ToolRegistry)
 *   - Memory writes
 *   - Policy violations
 *
 * All entries include: timestamps, token usage, duration, outcome.
 */

import fs from "node:fs/promises";
import path from "node:path";

// ─── Sub-Agent History Registry ──────────────────────────────────────────────

export interface SubAgentHistoryEntry {
    agentId: string;
    parentRunId: string;
    role: string;
    task: string;
    status: "running" | "completed" | "failed" | "killed";
    startedAt: string;
    completedAt?: string;
    durationMs?: number;
    tokensUsed: number;
    stepsTaken: number;
    depth: number;
    output?: string;
    error?: string;
    findings?: string[];
    modifiedFiles?: string[];
}

const SUBAGENT_HISTORY_FILE = "subagent-history.jsonl";

export async function logSubAgentHistory(
    projectRoot: string,
    entry: SubAgentHistoryEntry,
): Promise<void> {
    try {
        const dir = path.join(projectRoot, ".phasezero", "logs");
        await fs.mkdir(dir, { recursive: true });
        const p = path.join(dir, SUBAGENT_HISTORY_FILE);
        await fs.appendFile(p, JSON.stringify(entry) + "\n", "utf-8");
    } catch {
        // Non-fatal
    }
}

export async function readSubAgentHistory(
    projectRoot: string,
    maxEntries = 50,
    statusFilter?: string,
): Promise<SubAgentHistoryEntry[]> {
    try {
        const p = path.join(projectRoot, ".phasezero", "logs", SUBAGENT_HISTORY_FILE);
        const raw = await fs.readFile(p, "utf-8");
        let entries = raw
            .split("\n")
            .filter(Boolean)
            .map((l) => {
                try { return JSON.parse(l) as SubAgentHistoryEntry; } catch { return null; }
            })
            .filter(Boolean) as SubAgentHistoryEntry[];

        if (statusFilter && statusFilter !== "all") {
            entries = entries.filter((e) => e.status === statusFilter);
        }

        return entries.slice(-maxEntries);
    } catch {
        return [];
    }
}

// ─── Interaction Report ──────────────────────────────────────────────────────

export interface InteractionReport {
    runId: string;
    timestamp: string;
    userInput: string;
    totalSteps: number;
    totalToolCalls: number;
    totalTokens: number;
    durationMs: number;
    outcome: "success" | "error" | "budget_exhausted" | "loop_detected";
    subAgentsSpawned: number;
    memoryWriteCount: number;
    policyViolationCount: number;
    circuitBreakerTrips: number;
}

const INTERACTION_REPORT_FILE = "interaction-reports.jsonl";

export async function logInteractionReport(
    projectRoot: string,
    report: InteractionReport,
): Promise<void> {
    try {
        const dir = path.join(projectRoot, ".phasezero", "logs");
        await fs.mkdir(dir, { recursive: true });
        const p = path.join(dir, INTERACTION_REPORT_FILE);
        await fs.appendFile(p, JSON.stringify(report) + "\n", "utf-8");
    } catch {
        // Non-fatal
    }
}

export async function readInteractionReports(
    projectRoot: string,
    maxEntries = 20,
): Promise<InteractionReport[]> {
    try {
        const p = path.join(projectRoot, ".phasezero", "logs", INTERACTION_REPORT_FILE);
        const raw = await fs.readFile(p, "utf-8");
        return raw
            .split("\n")
            .filter(Boolean)
            .slice(-maxEntries)
            .map((l) => {
                try { return JSON.parse(l) as InteractionReport; } catch { return null; }
            })
            .filter(Boolean) as InteractionReport[];
    } catch {
        return [];
    }
}

// ─── Aggregate Stats ─────────────────────────────────────────────────────────

export interface AggregateStats {
    totalRuns: number;
    totalToolCalls: number;
    totalTokens: number;
    avgDurationMs: number;
    successRate: number;
    subAgentsSpawned: number;
    memoryWrites: number;
    policyViolations: number;
    circuitBreakerTrips: number;
    topTools: Array<{ toolId: string; count: number }>;
}

export async function computeAggregateStats(
    projectRoot: string,
): Promise<AggregateStats> {
    const reports = await readInteractionReports(projectRoot, 1000);

    if (reports.length === 0) {
        return {
            totalRuns: 0,
            totalToolCalls: 0,
            totalTokens: 0,
            avgDurationMs: 0,
            successRate: 0,
            subAgentsSpawned: 0,
            memoryWrites: 0,
            policyViolations: 0,
            circuitBreakerTrips: 0,
            topTools: [],
        };
    }

    const totalRuns = reports.length;
    const totalToolCalls = reports.reduce((s, r) => s + r.totalToolCalls, 0);
    const totalTokens = reports.reduce((s, r) => s + r.totalTokens, 0);
    const avgDurationMs = reports.reduce((s, r) => s + r.durationMs, 0) / totalRuns;
    const successCount = reports.filter((r) => r.outcome === "success").length;
    const successRate = successCount / totalRuns;
    const subAgentsSpawned = reports.reduce((s, r) => s + r.subAgentsSpawned, 0);
    const memoryWrites = reports.reduce((s, r) => s + r.memoryWriteCount, 0);
    const policyViolations = reports.reduce((s, r) => s + r.policyViolationCount, 0);
    const circuitBreakerTrips = reports.reduce((s, r) => s + r.circuitBreakerTrips, 0);

    return {
        totalRuns,
        totalToolCalls,
        totalTokens,
        avgDurationMs,
        successRate,
        subAgentsSpawned,
        memoryWrites,
        policyViolations,
        circuitBreakerTrips,
        topTools: [], // Would need tool-call-level data
    };
}
