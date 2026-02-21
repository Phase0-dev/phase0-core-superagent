/**
 * Tier 1 Handler: Lightweight structured execution.
 *
 * Single-pass reasoning with bounded tool use (max 3 tools per step).
 * Builds context, runs one LLM decide call, executes tools, returns.
 * No reflection loop, no sub-agents, no re-planning.
 *
 * OpenClaw-aligned: uses the same tool decider as Tier 2 but with
 * restricted budget and gating. Persists steps to session.
 */

import type { PhaseZeroConfig } from "../../../config/schema.js";
import type { LLMProvider } from "../../../llm/provider.js";
import type {
  TranscriptMessage,
  BudgetState,
  ToolGatingPolicy,
  ToolDeciderResult,
  StepLogEntry,
} from "../../types.js";
import type { WorkingSet } from "../../context/working-set.js";
import type { RuntimeContext } from "../../execution/orchestrator.js";
import { buildContextChunks, assembleContext } from "../../context/builder.js";
import { LLMToolDecider } from "../../tools/llm-decider.js";
import { executeTool, type ToolExecutionResult } from "../../tools/executor.js";
import { logInteraction } from "../../monitoring/logger.js";
import { loadSkillDescriptors } from "../../../skills/registry/loader.js";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";

export interface Tier1Options {
  projectRoot: string;
  config: PhaseZeroConfig;
  llmProvider?: LLMProvider;
  sessionId?: string;
  sessionHistory?: TranscriptMessage[];
  budget?: BudgetState;
  workingSet?: WorkingSet;
  toolGating?: ToolGatingPolicy;
  /** RuntimeContext for subsystem integration (skills, circuit breaker, token accounting). */
  runtimeContext?: RuntimeContext;
}

export interface Tier1Result {
  ok: boolean;
  output?: string;
  error?: string;
  tokensUsed?: number;
  stepsTaken?: number;
  toolCallLogs?: StepLogEntry[];
}

const TIER1_MAX_TOOL_CALLS = 3;
const TIER1_TOOL_TIMEOUT_MS = 30_000;

export async function handleTier1(
  prompt: string,
  options: Tier1Options,
): Promise<Tier1Result> {
  const {
    projectRoot,
    config,
    sessionId,
    sessionHistory = [],
    budget,
    workingSet,
    toolGating,
    runtimeContext: ctx,
  } = options;

  // Resolve LLM provider: RuntimeContext > explicit > none
  const llmProvider = ctx?.llmProvider ?? options.llmProvider;
  if (!llmProvider) {
    return {
      ok: false,
      error: "No LLM provider configured for Tier 1",
    };
  }

  const resolvedRoot = path.resolve(projectRoot);
  let totalTokensUsed = 0;

  try {
    // ─── 1. Build Context (lightweight: smaller budget) ───────────────

    const maxContextTokens = Math.min(config.contextSize || 8192, 4096); // Tier 1 cap
    const chunks = await buildContextChunks({
      projectRoot: resolvedRoot,
      prompt,
      config,
      sessionHistory: sessionHistory.slice(-10), // Limit history for Tier 1
      workingSet,
      llmProvider,
      budget,
      sessionId,
      maxContextTokens,
    });
    const context = assembleContext(chunks, maxContextTokens);

    // ─── 2. Load Skills: RuntimeContext > disk ─────────────────────────

    let enabledSkills: Map<string, import("../../../skills/registry/types.js").SkillDescriptor>;

    if (ctx?.skills) {
      // Use pre-loaded, validated skills from RuntimeContext
      enabledSkills = new Map(
        [...ctx.skills.entries()].filter(([id]) => config.skillsEnabled[id] !== false),
      );
    } else {
      // Fallback: load from disk
      const allSkillsList = await loadSkillDescriptors();
      enabledSkills = new Map(
        allSkillsList
          .filter((s) => config.skillsEnabled[s.id] !== false)
          .map((s) => [s.id, s]),
      );
    }

    // Apply tool gating
    let filteredSkillIds = [...enabledSkills.keys()];
    if (toolGating?.allowedTools && toolGating.allowedTools.length > 0) {
      filteredSkillIds = filteredSkillIds.filter((id) =>
        toolGating.allowedTools!.includes(id),
      );
    }
    if (toolGating?.blockedTools && toolGating.blockedTools.length > 0) {
      filteredSkillIds = filteredSkillIds.filter(
        (id) => !toolGating.blockedTools!.includes(id),
      );
    }

    const skillDescriptors = filteredSkillIds
      .map((id) => enabledSkills.get(id)!)
      .filter(Boolean);

    // ─── 3. LLM Tool Decision (single pass) ──────────────────────────

    const decider = new LLMToolDecider(llmProvider);
    const decision: ToolDeciderResult = await decider.decide({
      projectRoot: resolvedRoot,
      prompt,
      context,
      sessionHistory: sessionHistory.slice(-10),
      enabledSkillIds: filteredSkillIds,
      previousSteps: [],
      skills: skillDescriptors,
      toolGating,
      remainingBudget: budget?.maxTokens
        ? budget.maxTokens - budget.tokensUsed
        : undefined,
    });

    if (decision.tokenUsage) {
      totalTokensUsed += decision.tokenUsage.total_tokens;
    }

    // ─── 4. If done without tools, return immediately ─────────────────

    if (decision.done && decision.finalText) {
      // Persist to session
      if (sessionId) {
        await persistTier1Session(resolvedRoot, sessionId, prompt, decision.finalText);
      }
      return {
        ok: true,
        output: decision.finalText,
        tokensUsed: totalTokensUsed,
        stepsTaken: 0,
      };
    }

    // ─── 5. Execute Tools (bounded: max 3) ────────────────────────────

    const toolCalls = (decision.toolCalls || []).slice(0, TIER1_MAX_TOOL_CALLS);
    const toolResults: Array<{ toolId: string; output?: unknown; error?: string }> = [];
    const toolCallLogs: StepLogEntry["toolCalls"] = [];

    for (const call of toolCalls) {
      const skill = enabledSkills.get(call.toolId);
      if (!skill) {
        toolResults.push({
          toolId: call.toolId,
          error: `Unknown tool: ${call.toolId}`,
        });
        toolCallLogs.push({
          toolId: call.toolId,
          input: call.input,
          error: `Unknown tool: ${call.toolId}`,
        });
        continue;
      }

      // Track working set for file-related tools
      if (call.input?.prompt && workingSet) {
        // Heuristic: if prompt contains file path-like strings, track them
        const fileMatch = call.input.prompt.match(/[\w./\\-]+\.\w{1,5}/g);
        if (fileMatch) {
          for (const f of fileMatch) workingSet.add(f);
        }
      }

      // Circuit breaker check (if RuntimeContext provides one)
      if (ctx?.circuitBreaker) {
        const cbCheck = ctx.circuitBreaker.canExecute(call.toolId);
        if (!cbCheck.allowed) {
          toolResults.push({
            toolId: call.toolId,
            error: `Circuit breaker: ${cbCheck.reason}`,
          });
          toolCallLogs.push({
            toolId: call.toolId,
            input: call.input,
            error: `Circuit breaker: ${cbCheck.reason}`,
          });
          continue;
        }
      }

      const result: ToolExecutionResult = await executeTool(
        resolvedRoot,
        call.toolId,
        skill,
        call.input,
        sessionId,
        {
          timeoutMs: TIER1_TOOL_TIMEOUT_MS,
          llmProvider,
          policyEngine: ctx?.policyEngine,
          memoCache: ctx?.memoCache,
        },
      );

      // Record circuit breaker outcome
      if (ctx?.circuitBreaker) {
        if (result.ok) {
          ctx.circuitBreaker.recordSuccess(call.toolId);
        } else if (result.error) {
          ctx.circuitBreaker.recordFailure(call.toolId, result.error);
        }
      }

      toolResults.push({
        toolId: call.toolId,
        output: result.output,
        error: result.error,
      });
      toolCallLogs.push(result.log);
    }

    // ─── 6. Format Final Output ───────────────────────────────────────

    let output = decision.continueReasoning || "";

    // Append tool results
    if (toolResults.length > 0) {
      const resultsText = toolResults
        .map((r) => {
          if (r.error) return `[${r.toolId}] Error: ${r.error}`;
          const outStr =
            typeof r.output === "string"
              ? r.output
              : JSON.stringify(r.output, null, 2);
          return `[${r.toolId}] ${outStr?.slice(0, 2000) || "(no output)"}`;
        })
        .join("\n\n");

      output = output
        ? `${output}\n\nTool Results:\n${resultsText}`
        : resultsText;
    }

    // If there was a final text from the decider, use it instead
    if (decision.finalText) {
      output = decision.finalText;
    }

    // Persist
    if (sessionId && output) {
      await persistTier1Session(resolvedRoot, sessionId, prompt, output);
    }

    // Log interaction
    try {
      const runId = `tier1-${Date.now()}-${randomUUID().slice(0, 8)}`;
      const stepLogs = [
        {
          stepIndex: 0,
          reasoning: decision.continueReasoning,
          toolCalls: toolCallLogs,
          toolResults: toolResults.map((r) => ({
            toolId: r.toolId,
            output: r.output,
            error: r.error,
          })),
          done: true,
        },
      ];
      await logInteraction(resolvedRoot, {
        timestamp: new Date().toISOString(),
        sessionId,
        runId,
        userInput: prompt,
        reasoning: decision.continueReasoning,
        toolCalls: toolCallLogs,
        finalOutput: output || "(Tier 1 completed with no output)",
        metadata: {
          tier: 1,
          tokensUsed: totalTokensUsed,
          stepsTaken: 1,
          toolCallCount: toolCallLogs.length,
        },
        steps: stepLogs,
        messages: sessionHistory,
      });
    } catch {
      // Logging failure is non-fatal
    }

    // Record token usage in RuntimeContext accountant
    if (ctx?.tokenAccountant && totalTokensUsed) {
      ctx.tokenAccountant.record("prompt", totalTokensUsed, "tier1-run");
    }

    return {
      ok: true,
      output: output || "(Tier 1 completed with no output)",
      tokensUsed: totalTokensUsed,
      stepsTaken: 1,
      toolCallLogs: [
        {
          stepIndex: 0,
          reasoning: decision.continueReasoning,
          toolCalls: toolCallLogs,
          toolResults: toolResults.map((r) => ({
            toolId: r.toolId,
            output: r.output,
            error: r.error,
          })),
          done: true,
        },
      ],
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    // Log error interaction
    try {
      const runId = `tier1-error-${Date.now()}-${randomUUID().slice(0, 8)}`;
      await logInteraction(resolvedRoot, {
        timestamp: new Date().toISOString(),
        sessionId,
        runId,
        userInput: prompt,
        error: errorMsg,
        metadata: {
          tier: 1,
        },
        messages: sessionHistory,
      });
    } catch {
      // Logging failure is non-fatal
    }
    return {
      ok: false,
      error: errorMsg,
    };
  }
}

// ─── Session Persistence ─────────────────────────────────────────────────────

async function persistTier1Session(
  projectRoot: string,
  sessionId: string,
  prompt: string,
  response: string,
): Promise<void> {
  try {
    const sessionPath = path.join(
      projectRoot,
      ".phasezero",
      "sessions",
      `${sessionId}.json`,
    );
    const sessionDir = path.dirname(sessionPath);
    await fs.mkdir(sessionDir, { recursive: true });

    let session: any;
    try {
      const existing = await fs.readFile(sessionPath, "utf-8");
      session = JSON.parse(existing);
    } catch {
      session = {
        sessionId,
        messages: [],
        updatedAt: new Date().toISOString(),
      };
    }

    const now = new Date().toISOString();
    session.messages.push(
      { role: "user", content: prompt, timestamp: now },
      { role: "assistant", content: response, timestamp: now },
    );
    session.updatedAt = now;

    // Cap at 40 messages
    if (session.messages.length > 40) {
      session.messages = session.messages.slice(-40);
    }

    await fs.writeFile(sessionPath, JSON.stringify(session, null, 2));
  } catch {
    // Non-fatal
  }
}
