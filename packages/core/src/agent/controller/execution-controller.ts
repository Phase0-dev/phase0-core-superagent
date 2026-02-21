/**
 * Execution Controller: Three-tier prompt routing with full budget-aware orchestration.
 *
 * Production architecture:
 *   Tier 0 → Direct conversational response (no tools, no loop, minimal context)
 *   Tier 1 → Lightweight structured execution (bounded tools, single-pass, light context)
 *   Tier 2 → Full autonomous agent loop (multi-step, reflection, memory, sub-agents)
 *
 * RuntimeContext threading:
 *   All subsystems (circuitBreaker, tokenAccountant, policyEngine, memoCache, memoryManager,
 *   skills) are created once by bootstrapRuntime() and threaded through every tier.
 *   No duplicate instances. No ad-hoc subsystem creation.
 */

import type { PhaseZeroConfig } from "../../config/schema.js";
import type { LLMProvider } from "../../llm/provider.js";
import type { TranscriptMessage, BudgetState, ToolGatingPolicy } from "../types.js";
import type { RuntimeContext } from "../execution/orchestrator.js";
import {
  routePrompt,
  routePromptWithLLM,
  type ExecutionTier,
  type RouteResult,
} from "./complexity-router.js";
import { handleTier0 } from "./tiers/tier0-handler.js";
import { handleTier1 } from "./tiers/tier1-handler.js";
import { runLoop } from "../execution/loop.js";
import { createWorkingSet } from "../context/working-set.js";
import { compressShortToLong } from "../memory/storage.js";
import { appendSessionMessages } from "../memory/session.js";
import {
  buildContextChunks,
  assembleContext,
  needsCompaction,
  compactSessionHistory,
} from "../context/builder.js";
import { runHooks } from "../hooks/hooks-runner.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ExecutionControllerOptions {
  projectRoot: string;
  config: PhaseZeroConfig;
  llmProvider?: LLMProvider;
  /**
   * RuntimeContext from bootstrapRuntime().
   * This is the canonical way to run the controller in production.
   * All subsystems are sourced from this context — no duplicates.
   */
  runtimeContext?: RuntimeContext;
}

export interface ExecutionControllerRunOptions {
  sessionId?: string;
  forceTier?: ExecutionTier;
  /** Pre-loaded session history (avoids re-reading from disk). */
  sessionHistory?: TranscriptMessage[];
  /** Execution depth for sub-agent hierarchy. */
  executionDepth?: number;
  /** Tool gating policy override. */
  toolGating?: ToolGatingPolicy;
}

export interface ExecutionControllerResult {
  ok: boolean;
  output?: string;
  error?: string;
  tier: ExecutionTier;
  /** Route decision metadata. */
  routeReason?: string;
  /** Token usage for the entire execution. */
  tokensUsed?: number;
  /** Steps taken (Tier 2 only). */
  stepsTaken?: number;
  /** Working set: files touched during execution. */
  workingSetPaths?: string[];
  /** Whether memory compression was triggered post-run. */
  memoryCompressed?: boolean;
}

// ─── Counter for memory compression scheduling ──────────────────────────────

let runCounter = 0;

// ─── Controller ──────────────────────────────────────────────────────────────

export async function runWithController(
  prompt: string,
  options: ExecutionControllerOptions,
  runOpts?: ExecutionControllerRunOptions,
): Promise<ExecutionControllerResult> {
  const { projectRoot, config, runtimeContext: ctx } = options;

  // Resolve LLM provider: RuntimeContext > explicit > none
  const llmProvider = ctx?.llmProvider ?? options.llmProvider;
  const sessionId = runOpts?.sessionId;
  const executionDepth = runOpts?.executionDepth ?? 0;

  // ─── 1. Prompt Validation ──────────────────────────────────────────────

  const maxPromptChars = config.maxPromptChars ?? 100_000;
  const sanitizedPrompt =
    prompt.length > maxPromptChars
      ? prompt.slice(0, maxPromptChars) + "\n[... truncated ...]"
      : prompt;

  // ─── 2. Determine Execution Tier ──────────────────────────────────────

  let tier: ExecutionTier;
  let routeReason: string;

  if (runOpts?.forceTier !== undefined) {
    tier = runOpts.forceTier;
    routeReason = `Forced to Tier ${tier}`;
  } else if (config.executionTier && config.executionTier !== "auto") {
    tier = parseInt(config.executionTier, 10) as ExecutionTier;
    routeReason = `Config override: Tier ${tier}`;
  } else if (
    config.complexityDetection?.useSmallModelFallback &&
    llmProvider
  ) {
    const route = await routePromptWithLLM(
      sanitizedPrompt,
      config,
      llmProvider as { chat: (messages: unknown[]) => Promise<unknown> },
    );
    tier = route.tier;
    routeReason = route.reason;
  } else {
    const route: RouteResult = routePrompt(sanitizedPrompt, config);
    tier = route.tier;
    routeReason = route.reason;
  }

  // ─── 3. Initialize Budget State ───────────────────────────────────────

  const budget: BudgetState = {
    maxTokens: config.maxTokenBudget ?? 0,
    tokensUsed: 0,
    maxSteps: tier === 2 ? (config.maxLoopSteps ?? 10) : (tier === 1 ? 3 : 1),
    stepsUsed: 0,
    maxToolRetries: 2,
    toolRetriesUsed: 0,
    startTimeMs: Date.now(),
    wallClockLimitMs: config.runTimeoutMs ?? 0,
  };

  // Record prompt tokens in accountant if RuntimeContext is available
  if (ctx?.tokenAccountant) {
    ctx.tokenAccountant.recordText("prompt", sanitizedPrompt, "user-prompt");
  }

  // ─── 4. Initialize Working Set ────────────────────────────────────────

  const workingSet = createWorkingSet();

  // ─── 5. Execute Based on Tier ─────────────────────────────────────────

  let result: ExecutionControllerResult;

  // ── SessionStart Hook (§3) ───────────────────────────────────────
  const hooks = ctx?.hooks ?? [];
  if (hooks.length > 0) {
    runHooks(hooks, {
      event: "SessionStart",
      projectRoot,
      sessionId,
    }).catch(() => { }); // Non-fatal
  }

  try {
    switch (tier) {
      case 0: {
        // Tier 0: Direct response — minimal context, no tools
        const t0Result = await handleTier0(sanitizedPrompt, {
          projectRoot,
          config,
          llmProvider,
          sessionId,
          sessionHistory: runOpts?.sessionHistory,
          runtimeContext: ctx,
        });

        // Record token usage in accountant
        if (ctx?.tokenAccountant && t0Result.tokensUsed) {
          ctx.tokenAccountant.record("prompt", t0Result.tokensUsed, "tier0");
        }

        result = {
          ok: t0Result.ok,
          output: t0Result.output,
          error: t0Result.error,
          tier: 0,
          routeReason,
          tokensUsed: t0Result.tokensUsed,
        };
        break;
      }

      case 1: {
        // Tier 1: Lightweight structured — bounded tools, single-pass context
        const t1Result = await handleTier1(sanitizedPrompt, {
          projectRoot,
          config,
          llmProvider,
          sessionId,
          sessionHistory: runOpts?.sessionHistory,
          budget,
          workingSet,
          toolGating: runOpts?.toolGating,
          runtimeContext: ctx,
        });

        // Record token usage in accountant
        if (ctx?.tokenAccountant && t1Result.tokensUsed) {
          ctx.tokenAccountant.record("prompt", t1Result.tokensUsed, "tier1");
        }

        result = {
          ok: t1Result.ok,
          output: t1Result.output,
          error: t1Result.error,
          tier: 1,
          routeReason,
          tokensUsed: t1Result.tokensUsed,
          stepsTaken: t1Result.stepsTaken,
          workingSetPaths: workingSet.toArray(),
        };
        break;
      }

      case 2:
      default: {
        // Tier 2: Full agent loop — multi-step, reflection, memory, sub-agents

        // Check for session history compaction
        const sessionHistory = runOpts?.sessionHistory ?? [];
        let compactionSummary: string | undefined;
        const maxContextTokens = config.contextSize || 8192;

        if (needsCompaction(sessionHistory, maxContextTokens)) {
          const compacted = await compactSessionHistory(
            sessionHistory,
            maxContextTokens,
            llmProvider,
          );
          compactionSummary = compacted.summary || undefined;
          // Use retained messages going forward
          const retainedHistory = compacted.retained;

          // Build context with compaction
          const chunks = await buildContextChunks({
            projectRoot,
            prompt: sanitizedPrompt,
            config,
            sessionHistory: retainedHistory,
            workingSet,
            llmProvider,
            compactionSummary,
            budget,
            sessionId,
            maxContextTokens,
          });
          const context = assembleContext(chunks, maxContextTokens);

          const loopResult = await runLoop({
            projectRoot,
            prompt: sanitizedPrompt,
            config,
            llmProvider,
            sessionId,
            context,
            sessionHistory: retainedHistory,
            budget,
            workingSet,
            executionDepth,
            toolGating: runOpts?.toolGating,
            runtimeContext: ctx,
          });

          result = {
            ok: loopResult.ok,
            output: loopResult.output,
            error: loopResult.error,
            tier: 2,
            routeReason,
            tokensUsed: loopResult.tokensUsed,
            stepsTaken: loopResult.stepsTaken,
            workingSetPaths: workingSet.toArray(),
          };
        } else {
          // No compaction needed — build context normally
          const chunks = await buildContextChunks({
            projectRoot,
            prompt: sanitizedPrompt,
            config,
            sessionHistory,
            workingSet,
            llmProvider,
            budget,
            sessionId,
            maxContextTokens,
          });
          const context = assembleContext(chunks, maxContextTokens);

          const loopResult = await runLoop({
            projectRoot,
            prompt: sanitizedPrompt,
            config,
            llmProvider,
            sessionId,
            context,
            sessionHistory,
            budget,
            workingSet,
            executionDepth,
            toolGating: runOpts?.toolGating,
            runtimeContext: ctx,
          });

          result = {
            ok: loopResult.ok,
            output: loopResult.output,
            error: loopResult.error,
            tier: 2,
            routeReason,
            tokensUsed: loopResult.tokensUsed,
            stepsTaken: loopResult.stepsTaken,
            workingSetPaths: workingSet.toArray(),
          };
        }
        break;
      }
    }
  } catch (err) {
    result = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      tier,
      routeReason,
    };
  }

  // ─── 5b. Session Persistence (Tier 2 - Tier 0/1 persist in handlers) ──

  if (result.ok && sessionId && result.output && tier === 2) {
    try {
      await appendSessionMessages(projectRoot, sessionId, [
        { role: "user", content: sanitizedPrompt, timestamp: new Date().toISOString() },
        { role: "assistant", content: result.output, timestamp: new Date().toISOString() },
      ]);
    } catch {
      // Session persistence failure is non-fatal
    }
  }

  // ─── 6. Post-Run Memory Compression ──────────────────────────────────
  // Adaptive short-to-long memory compression was removed in favor of purely
  // context-based auto-memory extraction via MEMORY.md and the new MemoryManager.
  result.memoryCompressed = false;

  // ─── 7. Post-Run: Reset policy counters ──────────────────────────────

  if (ctx?.policyEngine) {
    ctx.policyEngine.resetRunCounters();
  }

  // ─── 8. Post-Run: Persist circuit breaker state ──────────────────────

  if (ctx?.circuitBreaker) {
    await ctx.circuitBreaker.persistRecoverySummary().catch(() => { });
  }

  // ── SessionEnd Hook (§3) ────────────────────────────────────────
  if (hooks.length > 0) {
    runHooks(hooks, {
      event: "SessionEnd",
      projectRoot,
      sessionId,
      agentOutput: result.output,
    }).catch(() => { }); // Non-fatal
  }

  return result;
}
