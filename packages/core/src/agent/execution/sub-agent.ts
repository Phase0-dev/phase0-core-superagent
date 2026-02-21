/**
 * Sub-Agent Executor: Hierarchical agent spawning with isolated context.
 *
 * OpenClaw-aligned architecture:
 *   - Parent agent acts as strategist, delegates scoped tasks to sub-agents
 *   - Sub-agents have isolated context, restricted tools, bounded budgets
 *   - Results are structured (findings, modified files, token usage)
 *   - Depth limit prevents unbounded recursion
 *   - Parent can steer/kill sub-agents
 *
 * Usage: Parent calls spawnSubAgent() which creates a new runLoop() execution
 *        at depth+1 with a scoped context and restricted tool set.
 */

import type { PhaseZeroConfig } from "../../config/schema.js";
import type { LLMProvider } from "../../llm/provider.js";
import type {
    SubAgentConfig,
    SubAgentResult,
    ToolGatingPolicy,
} from "../types.js";
import type { RuntimeContext } from "../execution/orchestrator.js";
import { runLoop } from "../execution/loop.js";
import { assembleContext } from "../context/builder.js";
import type { ContextChunk } from "../types.js";
import { createWorkingSet } from "../context/working-set.js";
import { retrieveRelevantFiles } from "../memory/retrieval.js";

import { TokenAccountant } from "../monitoring/accountant.js";
import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { ensureMemoryDir } from "../memory/storage.js";

interface SubAgentRegistryEntry {
    agentId: string;
    config: SubAgentConfig;
    startedAt: number;
    status: "running" | "completed" | "failed" | "killed";
    result?: SubAgentResult;
    updatedAt: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_SUB_AGENT_MAX_STEPS = 5;
const DEFAULT_SUB_AGENT_TOKEN_BUDGET = 10_000;
const MAX_SUB_AGENT_DEPTH = 3;

// ─── Sub-Agent Registry ──────────────────────────────────────────────────────

// ─── Persistent Sub-Agent Registry ──────────────────────────────────────────

const REGISTRY_FILENAME = "sub-agents.json";
let registryCache: Map<string, SubAgentRegistryEntry> | null = null;

async function getRegistryPath(projectRoot: string): Promise<string> {
    await ensureMemoryDir(projectRoot);
    return path.join(projectRoot, ".phasezero", "memory", REGISTRY_FILENAME);
}

async function loadRegistry(projectRoot: string): Promise<Map<string, SubAgentRegistryEntry>> {
    if (registryCache) return registryCache;
    try {
        const p = await getRegistryPath(projectRoot);
        const raw = await fs.readFile(p, "utf-8");
        const data = JSON.parse(raw) as SubAgentRegistryEntry[];
        registryCache = new Map(data.map(e => [e.agentId, e]));
    } catch {
        registryCache = new Map();
    }
    return registryCache!;
}

async function saveRegistry(projectRoot: string): Promise<void> {
    if (!registryCache) return;
    const p = await getRegistryPath(projectRoot);
    const data = Array.from(registryCache.values());
    const tmp = `${p}.tmp-${Date.now()}`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
    await fs.rename(tmp, p).catch(() => { });
}

export async function getActiveSubAgents(projectRoot: string): Promise<SubAgentRegistryEntry[]> {
    const reg = await loadRegistry(projectRoot);
    return Array.from(reg.values()).filter(a => a.status === "running");
}

export async function killSubAgent(projectRoot: string, agentId: string): Promise<boolean> {
    const reg = await loadRegistry(projectRoot);
    const agent = reg.get(agentId);
    if (agent && agent.status === "running") {
        agent.status = "killed";
        agent.updatedAt = Date.now();
        await saveRegistry(projectRoot);
        return true;
    }
    return false;
}

// ─── Spawn Sub-Agent ─────────────────────────────────────────────────────────

export interface SpawnSubAgentOptions {
    projectRoot: string;
    config: PhaseZeroConfig;
    llmProvider?: LLMProvider;
    sessionId?: string;
    /** Parent's execution depth. */
    parentDepth: number;
    /** Sub-agent role description. */
    role: string;
    /** Task for the sub-agent. */
    task: string;
    /** Scoped context: only what the sub-agent needs (not full project). */
    scopedContext?: string;
    /** List of tool IDs allowed for this sub-agent. If empty, uses default safe set. */
    toolAllowlist?: string[];
    /** Explicit constraints to inject into system prompt. */
    constraints?: string[];
    /** Tool restrictions (internal or advanced). */
    toolGating?: ToolGatingPolicy;
    maxSteps?: number;
    tokenBudget?: number;
    parentRunId?: string;
    /**
     * Parent's RuntimeContext. When provided, the sub-agent creates a child context
     * that shares the parent's circuit breaker (global failure tracking) and policy engine,
     * but uses a scoped token accountant with a carved-out budget.
     */
    runtimeContext?: RuntimeContext;
}

export async function spawnSubAgent(
    options: SpawnSubAgentOptions,
): Promise<SubAgentResult> {
    const {
        projectRoot,
        config,
        sessionId,
        parentDepth,
        role,
        task,
        scopedContext,
        toolGating,
        toolAllowlist,
        constraints,
        parentRunId,
        runtimeContext: parentCtx,
    } = options;

    // Resolve LLM provider: parent RuntimeContext > explicit > none
    const llmProvider = parentCtx?.llmProvider ?? options.llmProvider;

    const maxSubAgentDepth = config.maxSubAgentDepth ?? MAX_SUB_AGENT_DEPTH;
    const newDepth = parentDepth + 1;

    // Depth guard
    if (newDepth > maxSubAgentDepth) {
        return {
            agentId: "depth-exceeded",
            ok: false,
            output: "",
            error: `Sub-agent depth limit exceeded (${newDepth} > ${maxSubAgentDepth}). Cannot spawn deeper sub-agents.`,
            tokensUsed: 0,
            stepsTaken: 0,
        };
    }

    const agentId = `subagent-${randomUUID().slice(0, 8)}`;
    const maxSteps = options.maxSteps ?? DEFAULT_SUB_AGENT_MAX_STEPS;
    const tokenBudget = options.tokenBudget ?? DEFAULT_SUB_AGENT_TOKEN_BUDGET;

    // Tool gating logic
    const finalToolGating: ToolGatingPolicy = toolGating ?? { maxToolCalls: 10, maxRetriesPerTool: 1 };
    if (toolAllowlist) {
        finalToolGating.allowedTools = toolAllowlist;
    }

    const subAgentConfig: SubAgentConfig = {
        agentId,
        role,
        task,
        toolGating: finalToolGating,
        maxSteps,
        tokenBudget,
        depth: newDepth,
        parentRunId: parentRunId ?? "unknown",
        scopedContext,
    };

    // Register in active sub-agents
    // Register in persistent registry
    const reg = await loadRegistry(projectRoot);
    reg.set(agentId, {
        agentId,
        config: subAgentConfig,
        startedAt: Date.now(),
        status: "running",
        updatedAt: Date.now(),
    });
    await saveRegistry(projectRoot);

    try {
        // Build scoped context for the sub-agent
        const contextChunks: ContextChunk[] = [];

        // Sub-agent identity
        contextChunks.push({
            source: "IDENTITY",
            content: `# Sub-Agent Role\nYou are a sub-agent with role: ${role}\nYour task is scoped and specific. Focus only on the assigned task.\nDepth: ${newDepth}/${maxSubAgentDepth}`,
            estimatedTokens: 50,
            priority: 100,
        });

        // Constraints
        if (constraints && constraints.length > 0) {
            contextChunks.push({
                source: "TASK",
                content: `# Constraints\n${constraints.map(c => `- ${c}`).join("\n")}`,
                estimatedTokens: 50,
                priority: 100,
            });
        }

        // Scoped context from parent
        if (scopedContext) {
            contextChunks.push({
                source: "TASK",
                content: `# Scoped Context\n${scopedContext}`,
                estimatedTokens: Math.ceil(scopedContext.length / 4),
                priority: 90,
            });
        }

        // Retrieval: codebase + memory (deepened sub-agent context)
        const retrievalEnabled = config.retrievalEnabled !== false;
        const topK = Math.min(config.retrievalTopK ?? 10, 5); // Sub-agents get fewer chunks
        const charBudget = Math.min(config.retrievalCharBudget ?? 50_000, 15_000);

        if (retrievalEnabled) {
            const codeChunks = await retrieveRelevantFiles({
                projectRoot,
                query: task,
                topK,
                charBudget,
                activePaths: [],
            });

            if (codeChunks.length > 0) {
                const codeContent = codeChunks.map((c) => c.content).join("\n\n");
                contextChunks.push({
                    source: "RETRIEVED",
                    content: `# Relevant Code\n${codeContent}`,
                    estimatedTokens: Math.ceil(codeContent.length / 4),
                    priority: 70,
                });
            }

            if (parentCtx?.memoryManager) {
                const memContent = await parentCtx.memoryManager.retrieveContext(task, 3000).catch(() => "");
                if (memContent.trim()) {
                    contextChunks.push({
                        source: "MEMORY",
                        content: `# Memory\n${memContent}`,
                        estimatedTokens: Math.ceil(memContent.length / 4),
                        priority: 75,
                    });
                }
            }
        }

        const maxContextTokens = Math.min(
            config.contextSize || 8192,
            4096, // Sub-agents get smaller context windows
        );
        const context = assembleContext(contextChunks, maxContextTokens);

        // Create isolated working set
        const workingSet = createWorkingSet();

        // ─── Child RuntimeContext: share circuit breaker + policy, scope token budget ───
        // Sub-agents get a carved-out token budget from the parent.
        // Circuit breaker is shared so global meltdown detection works across agents.
        // Policy engine is shared so violation counts are global.
        let childCtx: RuntimeContext | undefined;
        if (parentCtx) {
            // Reserve tokens from parent's accountant
            const allocatedBudget = parentCtx.tokenAccountant.reserveForSubAgent(tokenBudget);
            const childAccountant = new TokenAccountant(allocatedBudget, config.contextSize ?? 128000);

            childCtx = {
                ...parentCtx,
                // Shared: circuitBreaker, policyEngine, memoCache, skills, defaultSkills
                // Scoped: separate token accountant with carved-out budget
                tokenAccountant: childAccountant,
            };

            // Record sub-agent spawn in parent accountant
            parentCtx.tokenAccountant.record("sub_agent", 0, `spawn:${agentId}`);
        }

        // Run the sub-agent loop
        const result = await runLoop({
            projectRoot,
            prompt: task,
            config: {
                ...config,
                maxLoopSteps: maxSteps,
                maxTokenBudget: tokenBudget,
            },
            llmProvider,
            sessionId: sessionId ? `${sessionId}-${agentId}` : agentId,
            context,
            sessionHistory: [], // Sub-agents start fresh
            budget: {
                maxTokens: tokenBudget,
                tokensUsed: 0,
                maxSteps,
                stepsUsed: 0,
                maxToolRetries: subAgentConfig.toolGating.maxRetriesPerTool ?? 1,
                toolRetriesUsed: 0,
                startTimeMs: Date.now(),
                wallClockLimitMs: config.runTimeoutMs ?? 120_000, // 2 min default for sub-agents
            },
            workingSet,
            executionDepth: newDepth,
            toolGating: subAgentConfig.toolGating,
            runtimeContext: childCtx,
        });

        // Roll child token usage up to parent accountant
        if (parentCtx && childCtx) {
            const childUsed = childCtx.tokenAccountant.getTotalUsed();
            if (childUsed > 0) {
                parentCtx.tokenAccountant.record("sub_agent", childUsed, `result:${agentId}`);
            }
        }

        // Build structured result
        const subResult: SubAgentResult = {
            agentId,
            ok: result.ok,
            output: result.output || "",
            error: result.error,
            findings: extractFindings(result.output || ""),
            modifiedFiles: workingSet.toArray(),
            tokensUsed: result.tokensUsed ?? 0,
            stepsTaken: result.stepsTaken ?? 0,
        };

        // Update registry
        const entry = reg.get(agentId);
        if (entry) {
            entry.status = result.ok ? "completed" : "failed";
            entry.result = subResult;
            entry.updatedAt = Date.now();
            await saveRegistry(projectRoot);
        }

        // Store sub-agent result in MemoryManager (scoped memory)
        if (parentCtx?.memoryManager && subResult.ok) {
            parentCtx.memoryManager.storeSubAgentResult(
                agentId,
                task,
                subResult.output,
            ).catch(() => { });
        }

        return subResult;
    } catch (err) {
        const errorResult: SubAgentResult = {
            agentId,
            ok: false,
            output: "",
            error: err instanceof Error ? err.message : String(err),
            tokensUsed: 0,
            stepsTaken: 0,
        };

        const entry = reg.get(agentId);
        if (entry) {
            entry.status = "failed";
            entry.result = errorResult;
            entry.updatedAt = Date.now();
            await saveRegistry(projectRoot);
        }

        return errorResult;
    }
}

// ─── Findings Extraction ─────────────────────────────────────────────────────

/**
 * Extract key findings from sub-agent output.
 * Simple heuristic: split by bullet points or numbered items.
 */
function extractFindings(output: string): string[] {
    if (!output) return [];

    const findings: string[] = [];
    const lines = output.split("\n");

    for (const line of lines) {
        const trimmed = line.trim();
        // Match bullet points, numbered items, or key statements
        if (
            /^[-*•]\s+/.test(trimmed) ||
            /^\d+\.\s+/.test(trimmed) ||
            /^(found|created|modified|updated|fixed|resolved|detected|identified):/i.test(trimmed)
        ) {
            findings.push(trimmed.replace(/^[-*•]\s+/, "").replace(/^\d+\.\s+/, ""));
        }
    }

    return findings.slice(0, 20); // Cap at 20 findings
}
