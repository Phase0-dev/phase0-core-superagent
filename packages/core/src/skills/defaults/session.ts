/**
 * Session Management + Spawn/Send Tools.
 *
 * §2.1 — Complete core tool suite:
 *   - sessions_spawn : Spawn a new sub-agent (first-class tool)
 *   - sessions_send  : Send a message to a running sub-agent
 *   - sessions_list  : List active/historical sub-agents
 *   - sessions_kill  : Terminate a running sub-agent
 *   - memory_get     : Retrieve a specific memory entry by ID
 *
 * All tools return structured JSON with token size and execution duration metadata.
 */

import type { SkillDescriptor, SkillRunArgs, SkillResult } from "../registry/types.js";

// ─── sessions_spawn ──────────────────────────────────────────────────────────

export const sessionsSpawnSkill: SkillDescriptor = {
    id: "sessions_spawn",
    name: "Spawn Sub-Agent",
    description:
        "Spawn a new sub-agent to handle a scoped task with isolated context, restricted tools, and bounded budget.",
    group: "core",
    riskLevel: "side-effect",
    tokenEstimate: 200,
    schema: {
        type: "object",
        properties: {
            objective: {
                type: "string",
                description: "The scoped task for the sub-agent to perform.",
            },
            constraints: {
                type: "string",
                description: "Constraints or restrictions (e.g., 'read-only', 'no file writes').",
            },
            context_scope: {
                type: "string",
                description: "What context to provide: 'full', 'minimal', or 'custom'.",
                enum: ["full", "minimal", "custom"],
            },
            tool_allowlist: {
                type: "string",
                description: "Comma-separated tool IDs the sub-agent may use.",
            },
            max_depth: {
                type: "number",
                description: "Max recursion depth for this sub-agent chain (default 2).",
            },
            max_steps: {
                type: "number",
                description: "Max steps the sub-agent may take (default 5).",
            },
            token_budget: {
                type: "number",
                description: "Token budget for the sub-agent (default 10000).",
            },
        },
        required: ["objective"],
    },
    run: async ({ projectRoot, prompt, options, llmProvider, executionDepth }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const objective = (options?.objective as string) || prompt;

        if (!objective) {
            return { ok: false, error: "objective is required." };
        }

        try {
            const { spawnSubAgent } = await import("../../agent/execution/sub-agent.js");
            const { loadConfig } = await import("../../config/io.js");

            const config = await loadConfig();
            const maxDepth = Number(options?.max_depth || 2);
            const currentDepth = executionDepth ?? 0;

            if (currentDepth >= maxDepth) {
                return {
                    ok: false,
                    error: `Max sub-agent depth (${maxDepth}) reached. Cannot spawn at depth ${currentDepth + 1}.`,
                };
            }

            const toolAllowlistRaw = (options?.tool_allowlist as string) || "";
            const toolAllowlist = toolAllowlistRaw
                ? toolAllowlistRaw.split(",").map((t) => t.trim()).filter(Boolean)
                : undefined;

            const constraintsStr = options?.constraints as string | undefined;
            const constraintsList = constraintsStr ? [constraintsStr] : undefined;

            const result = await spawnSubAgent({
                projectRoot,
                config,
                llmProvider,
                parentDepth: currentDepth,
                role: "task-executor",
                task: objective,
                maxSteps: Number(options?.max_steps || 5),
                tokenBudget: Number(options?.token_budget || 10_000),
                parentRunId: `parent-${Date.now()}`,
                toolAllowlist,
                constraints: constraintsList,
                scopedContext: constraintsStr
                    ? `Constraints: ${constraintsStr}\n\nTask: ${objective}`
                    : undefined,
            });

            const durationMs = Date.now() - start;
            const output = JSON.stringify({
                agentId: result.agentId,
                ok: result.ok,
                output: result.output?.slice(0, 2000),
                findings: result.findings,
                modifiedFiles: result.modifiedFiles,
                tokensUsed: result.tokensUsed,
                stepsTaken: result.stepsTaken,
                durationMs,
                tokenSize: Math.ceil(JSON.stringify(result).length / 4),
            }, null, 2);

            return { ok: result.ok, output, usage: { durationMs, tokens: result.tokensUsed } };
        } catch (err) {
            return {
                ok: false,
                error: `Failed to spawn sub-agent: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};

// ─── sessions_send ───────────────────────────────────────────────────────────

export const sessionsSendSkill: SkillDescriptor = {
    id: "sessions_send",
    name: "Send to Session",
    description: "Send a message or instruction to a running sub-agent session.",
    group: "core",
    riskLevel: "side-effect",
    tokenEstimate: 100,
    schema: {
        type: "object",
        properties: {
            agent_id: {
                type: "string",
                description: "The agent ID of the target sub-agent.",
            },
            message: {
                type: "string",
                description: "The message to send to the sub-agent.",
            },
        },
        required: ["agent_id", "message"],
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const agentId = options?.agent_id as string;
        const message = options?.message as string;

        if (!agentId || !message) {
            return { ok: false, error: "agent_id and message are required." };
        }

        try {
            const { default: fsp } = await import("node:fs/promises");
            const { default: pathMod } = await import("node:path");

            // Write message to sub-agent inbox
            const inboxDir = pathMod.join(projectRoot, ".phasezero", "memory", "inbox");
            await fsp.mkdir(inboxDir, { recursive: true });
            const inboxFile = pathMod.join(inboxDir, `${agentId}.jsonl`);

            const entry = {
                timestamp: new Date().toISOString(),
                from: "parent",
                message,
            };
            await fsp.appendFile(inboxFile, JSON.stringify(entry) + "\n", "utf-8");

            const durationMs = Date.now() - start;
            return {
                ok: true,
                output: JSON.stringify({
                    sent: true,
                    agentId,
                    messagePreview: message.slice(0, 200),
                    durationMs,
                }, null, 2),
                usage: { durationMs },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Failed to send to session: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};

// ─── sessions_list ───────────────────────────────────────────────────────────

export const sessionsListSkill: SkillDescriptor = {
    id: "sessions_list",
    name: "List Sessions",
    description: "List all active and recent sub-agent sessions with status and metadata.",
    group: "core",
    riskLevel: "safe",
    tokenEstimate: 50,
    schema: {
        type: "object",
        properties: {
            status: {
                type: "string",
                description: "Filter by status: 'running', 'completed', 'failed', 'killed', or 'all'. Default 'all'.",
                enum: ["running", "completed", "failed", "killed", "all"],
            },
        },
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const filterStatus = (options?.status as string) || "all";

        try {
            const { default: fsp } = await import("node:fs/promises");
            const { default: pathMod } = await import("node:path");
            const registryPath = pathMod.join(projectRoot, ".phasezero", "memory", "sub-agents.json");

            let entries: any[] = [];
            try {
                const raw = await fsp.readFile(registryPath, "utf-8");
                entries = JSON.parse(raw);
            } catch {
                // No registry yet
            }

            if (filterStatus !== "all") {
                entries = entries.filter((e: any) => e.status === filterStatus);
            }

            const summary = entries.map((e: any) => ({
                agentId: e.agentId,
                status: e.status,
                role: e.config?.role || "unknown",
                task: (e.config?.task || "").slice(0, 200),
                startedAt: new Date(e.startedAt).toISOString(),
                updatedAt: new Date(e.updatedAt).toISOString(),
                tokensUsed: e.result?.tokensUsed,
                stepsTaken: e.result?.stepsTaken,
            }));

            const durationMs = Date.now() - start;
            const output = JSON.stringify({
                total: summary.length,
                sessions: summary,
                durationMs,
                tokenSize: Math.ceil(JSON.stringify(summary).length / 4),
            }, null, 2);

            return { ok: true, output, usage: { durationMs } };
        } catch (err) {
            return {
                ok: false,
                error: `Failed to list sessions: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};

// ─── sessions_kill ───────────────────────────────────────────────────────────

export const sessionsKillSkill: SkillDescriptor = {
    id: "sessions_kill",
    name: "Kill Session",
    description: "Terminate a running sub-agent session by its agent ID.",
    group: "core",
    riskLevel: "side-effect",
    tokenEstimate: 50,
    schema: {
        type: "object",
        properties: {
            agent_id: {
                type: "string",
                description: "The agent ID of the sub-agent to kill.",
            },
        },
        required: ["agent_id"],
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const agentId = options?.agent_id as string;

        if (!agentId) {
            return { ok: false, error: "agent_id is required." };
        }

        try {
            const { killSubAgent } = await import("../../agent/execution/sub-agent.js");
            const killed = await killSubAgent(projectRoot, agentId);
            const durationMs = Date.now() - start;

            const output = JSON.stringify({
                agentId,
                killed,
                message: killed
                    ? `Sub-agent ${agentId} marked as killed.`
                    : `Sub-agent ${agentId} not found or not running.`,
                durationMs,
            }, null, 2);

            return { ok: killed, output, usage: { durationMs } };
        } catch (err) {
            return {
                ok: false,
                error: `Failed to kill session: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};

// ─── memory_get ──────────────────────────────────────────────────────────────

export const memoryGetSkill: SkillDescriptor = {
    id: "memory_get",
    name: "Get Memory",
    description: "Retrieve a specific memory entry by its ID.",
    group: "core",
    riskLevel: "safe",
    tokenEstimate: 30,
    schema: {
        type: "object",
        properties: {
            id: {
                type: "string",
                description: "The ID of the memory entry to retrieve.",
            },
        },
        required: ["id"],
    },
    run: async ({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> => {
        const start = Date.now();
        const memoryId = options?.id as string;

        if (!memoryId) {
            return { ok: false, error: "id is required." };
        }

        try {
            const { readLongTerm } = await import("../../agent/memory/storage.js");
            const longTerm = await readLongTerm(projectRoot);
            const entry = longTerm.entries.find((e: any) => e.id === memoryId);
            const durationMs = Date.now() - start;

            if (!entry) {
                return {
                    ok: false,
                    output: JSON.stringify({ found: false, id: memoryId, durationMs }),
                    error: `Memory entry "${memoryId}" not found.`,
                };
            }

            const output = JSON.stringify({
                found: true,
                entry,
                tokenSize: Math.ceil(JSON.stringify(entry).length / 4),
                durationMs,
            }, null, 2);

            return { ok: true, output, usage: { durationMs } };
        } catch (err) {
            return {
                ok: false,
                error: `Failed to get memory: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};

export const sessionTools = [
    sessionsSpawnSkill,
    sessionsSendSkill,
    sessionsListSkill,
    sessionsKillSkill,
    memoryGetSkill,
];
