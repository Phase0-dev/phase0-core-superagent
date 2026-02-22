/**
 * Core Agent Loop: Production-grade multi-step execution with reflection.
 *
 * OpenClaw-aligned execution flow:
 *   1. Build/refresh context (with working set and compaction)
 *   2. LLM decides: tool calls, reasoning, or final answer
 *   3. Execute tools (with gating, retries, loop detection)
 *   4. Record outcomes + update working set
 *   5. Budget check (tokens, steps, wall-clock)
 *   6. Mandatory reflection before termination (Tier 2)
 *   7. Re-plan if reflection indicates incomplete goal
 *   8. Repeat until done, budget exhausted, or circuit breaker
 *
 * Key features:
 *   - Budget-aware execution: tracks tokens, steps, wall-clock
 *   - Loop detection: generic repeat, poll no-progress, ping-pong, circuit breaker
 *   - Working set: tracks files touched for context boosting
 *   - Mandatory reflection: evaluates goal completion before termination
 *   - Early exit: if decider says done and reflection confirms, stop immediately
 *   - Sub-agent support: scoped execution at increased depth
 *   - Adaptive compression: when nearing budget, compress context
 */

import type { PhaseZeroConfig } from "../../config/schema.js";
import type { LLMProvider } from "../../llm/provider.js";
import type {
  TranscriptMessage,
  BudgetState,
  ToolGatingPolicy,
  ToolDeciderResult,
  StepLogEntry,
  LoopState,
} from "../types.js";
import { isBudgetExhausted, isNearingBudgetLimit } from "../types.js";
import type { WorkingSet } from "../context/working-set.js";
import { LLMToolDecider } from "../tools/llm-decider.js";
import {
  executeTool,
  type ToolExecutionResult,
  type ExecuteToolOptions,
} from "../tools/executor.js";
import {
  detectToolCallLoop,
  recordToolCall,
  recordToolCallOutcome,
} from "../policy/loops.js";
import { performReflection } from "../execution/reflect.js";
import { writeShortTerm } from "../memory/storage.js";
import { logInteraction } from "../monitoring/logger.js";
import { loadSkillDescriptors } from "../../skills/registry/loader.js";
import { WorkspacePluginLoader } from "../../skills/registry/plugins.js";
import { PolicyEngine } from "../policy/engine.js";
import { ToolMemoCache } from "../tools/memo-cache.js";
import { detectHallucinatedResults, extractCompletionMemory } from "../execution/plan.js";
import { CircuitBreaker } from "../policy/circuit.js";
import {
  assertTokenBudget,
  assertMemoryInjectionBudget,
  assertReflectionVerbosity,
  runSafetyChecks,
} from "../policy/safety.js";
import { logSubAgentHistory, logInteractionReport } from "../registries.js";
import { ExecutionTraceLogger } from "../execution/trace.js";
import { TokenAccountant } from "../monitoring/accountant.js";
import type { RuntimeContext } from "../execution/orchestrator.js";
import {
  shouldCompact,
  compactLoopContext,
  COMPACTION_INTERVAL_STEPS,
} from "../execution/compaction.js";
import { checkPreToolHooks, runHooks } from "../hooks/hooks-runner.js";
import path from "node:path";
import { randomUUID } from "node:crypto";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface RunLoopOptions {
  projectRoot: string;
  prompt: string;
  config: PhaseZeroConfig;
  llmProvider?: LLMProvider;
  sessionId?: string;
  /** Pre-assembled context string. */
  context: string;
  /** Session history for the LLM. */
  sessionHistory?: TranscriptMessage[];
  /** Budget tracking state. */
  budget?: BudgetState;
  /** Active working set for this run. */
  workingSet?: WorkingSet;
  /** Execution depth for sub-agent hierarchy. */
  executionDepth?: number;
  /** Tool gating policy. */
  toolGating?: ToolGatingPolicy;
  /**
   * RuntimeContext from bootstrapRuntime().
   * When provided, the loop uses its subsystems (circuitBreaker, tokenAccountant,
   * policyEngine, memoCache, skills) instead of creating duplicate instances.
   * This is the production path — every subsystem is a singleton.
   */
  runtimeContext?: RuntimeContext;
}

export interface RunLoopResult {
  ok: boolean;
  output?: string;
  error?: string;
  tokensUsed?: number;
  stepsTaken?: number;
  steps?: StepLogEntry[];
  workingSetPaths?: string[];
  /** Whether the run was terminated by budget exhaustion. */
  budgetExhausted?: boolean;
  /** Whether the run was terminated by loop detection. */
  loopDetected?: boolean;
  /** Reflection summary from the final step. */
  reflectionSummary?: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_MAX_STEPS = 10;
const DEFAULT_TOOL_TIMEOUT_MS = 60_000;
const DEFAULT_RUN_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes for local model multi-step runs

/** OpenClaw-aligned: max share of context window a single tool result may use. */
const MAX_TOOL_RESULT_CONTEXT_SHARE = 0.3;
/** Hard cap for a single tool result (chars). */
const HARD_MAX_TOOL_RESULT_CHARS = 400_000;
const MIN_TOOL_RESULT_KEEP_CHARS = 2_000;
const TOOL_RESULT_TRUNCATION_SUFFIX =
  "\n\n[Content truncated — too large for context. Request specific sections if you need more.]";

/** Truncate a single tool result string to fit context budget (head + suffix). */
function truncateToolResultText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const keepChars = Math.max(MIN_TOOL_RESULT_KEEP_CHARS, maxChars - TOOL_RESULT_TRUNCATION_SUFFIX.length);
  let cutPoint = keepChars;
  const lastNewline = text.lastIndexOf("\n", keepChars);
  if (lastNewline > keepChars * 0.8) cutPoint = lastNewline;
  return text.slice(0, cutPoint) + TOOL_RESULT_TRUNCATION_SUFFIX;
}

/** Max chars per tool result from context window (tokens). ~4 chars/token. */
function maxToolResultChars(contextWindowTokens: number): number {
  const maxTokens = Math.floor(contextWindowTokens * MAX_TOOL_RESULT_CONTEXT_SHARE);
  const maxChars = maxTokens * 4;
  return Math.min(maxChars, HARD_MAX_TOOL_RESULT_CHARS);
}

const CHARS_PER_TOKEN = 4;

// ─── Core Loop ───────────────────────────────────────────────────────────────

export async function runLoop(options: RunLoopOptions): Promise<RunLoopResult> {
  const {
    projectRoot,
    prompt,
    config,
    llmProvider,
    sessionId,
    context,
    sessionHistory = [],
    workingSet,
    executionDepth = 0,
    toolGating,
    runtimeContext: ctx,
  } = options;

  // Resolve LLM provider: RuntimeContext > explicit > none
  const resolvedLLM = ctx?.llmProvider ?? llmProvider;
  if (!resolvedLLM) {
    return { ok: false, error: "No LLM provider configured" };
  }

  const resolvedRoot = path.resolve(projectRoot);
  const maxSteps = config.maxLoopSteps ?? DEFAULT_MAX_STEPS;
  const runTimeoutMs = config.runTimeoutMs || DEFAULT_RUN_TIMEOUT_MS;
  const maxSubAgentDepth = config.maxSubAgentDepth ?? 3;

  // Budget state
  const budget: BudgetState = options.budget ?? {
    maxTokens: config.maxTokenBudget ?? 0,
    tokensUsed: 0,
    maxSteps,
    stepsUsed: 0,
    maxToolRetries: options.toolGating?.maxRetriesPerTool ?? 2,
    toolRetriesUsed: 0,
    startTimeMs: Date.now(),
    wallClockLimitMs: runTimeoutMs,
  };

  // Loop state
  const loopState: LoopState = {
    prompt,
    context,
    reasoning: "",
    toolCalls: [],
    toolResults: [],
    reflection: "",
    finalOutput: "",
    stepCount: 0,
    steps: [],
    toolCallHistory: [],
    tokensUsed: 0,
    tokenBudget: budget.maxTokens,
    runStartedAt: new Date().toISOString(),
    workingSetPaths: workingSet?.toArray() ?? [],
    totalToolCalls: 0,
    wallClockStartMs: Date.now(),
  };

  // Run ID for tracing
  const runId = `run-${Date.now()}-${randomUUID().slice(0, 8)}`;

  // Execution trace logger (§10)
  const traceLogger = new ExecutionTraceLogger(resolvedRoot, runId);

  // ─── Subsystem Resolution: RuntimeContext > Local Fallback ─────────
  // When RuntimeContext is provided, use its singleton subsystems.
  // When not provided (backward compat / sub-agent fallback), create locals.

  const tokenAccountant = ctx?.tokenAccountant
    ?? new TokenAccountant(budget.maxTokens, config.contextSize ?? 128000);
  tokenAccountant.recordText("context_assembly", context, "initial-context");

  const policyEngine = ctx?.policyEngine ?? new PolicyEngine(resolvedRoot, {
    maxSubAgentDepth: config.policy?.maxSubAgentDepth ?? maxSubAgentDepth,
    maxPromptChars: config.maxPromptChars,
    dangerousTools: config.policy?.dangerousTools,
    blockedTools: config.policy?.blockedTools,
    maxMemoryWritesPerRun: config.policy?.maxMemoryWritesPerRun,
    maxMemoryInjectionPct: config.policy?.maxMemoryInjectionPct,
    dangerousBudgetThreshold: config.policy?.dangerousBudgetThreshold,
    justificationRequired: config.policy?.justificationRequired as any,
  });

  const memoCache = ctx?.memoCache ?? new ToolMemoCache(resolvedRoot);
  const circuitBreaker = ctx?.circuitBreaker ?? new CircuitBreaker(resolvedRoot);

  // Reset circuit breaker state at the start of each new run.
  // This prevents stale failures from prior requests from cascading
  // into a meltdown on this run. Each request starts with a clean slate.
  circuitBreaker.resetAll();

  // Policy Stage 1: Pre-decision prompt validation
  const policyResult = await policyEngine.preDecisionPolicy(prompt);
  const effectivePrompt = policyResult.prompt;
  loopState.prompt = effectivePrompt;

  // Safety Rule 4: Memory injection budget check (§9)
  assertMemoryInjectionBudget(
    resolvedRoot,
    context.length,
    (config.contextSize ?? 128000) * CHARS_PER_TOKEN,
    config.policy?.maxMemoryInjectionPct ?? 30,
  );

  // ─── Skills: Use RuntimeContext skills or load fresh ──────────────
  // When RuntimeContext provides pre-loaded, validated skills, use them.
  // This avoids re-scanning the filesystem on every loop iteration.
  let enabledSkills: Map<string, import("../../skills/registry/types.js").SkillDescriptor>;

  if (ctx?.skills) {
    // RuntimeContext already has merged + validated skills
    enabledSkills = new Map(
      [...ctx.skills.entries()].filter(([id]) => config.skillsEnabled[id] !== false),
    );
  } else {
    // Fallback: load from disk (legacy path / sub-agents without ctx)
    const allSkillsList = await loadSkillDescriptors();
    const pluginLoader = new WorkspacePluginLoader(resolvedRoot);
    const workspacePlugins = await pluginLoader.loadPlugins().catch(() => []);
    const allSkills = [...allSkillsList, ...workspacePlugins];
    enabledSkills = new Map(
      allSkills
        .filter((s) => config.skillsEnabled[s.id] !== false)
        .map((s) => [s.id, s]),
    );
  }

  // Apply tool gating
  let filteredSkillIds = [...enabledSkills.keys()];
  if (toolGating?.allowedTools?.length) {
    filteredSkillIds = filteredSkillIds.filter((id) =>
      toolGating.allowedTools!.includes(id),
    );
  }
  if (toolGating?.blockedTools?.length) {
    filteredSkillIds = filteredSkillIds.filter(
      (id) => !toolGating.blockedTools!.includes(id),
    );
  }
  const skillDescriptors = filteredSkillIds
    .map((id) => enabledSkills.get(id)!)
    .filter(Boolean);

  // Initialize step tracking
  const steps: StepLogEntry[] = [];
  const decider = new LLMToolDecider(resolvedLLM);

  // ─── Main Loop ─────────────────────────────────────────────────────

  let finalOutput = "";
  let runOk = true;
  let runError: string | undefined;
  let budgetExhausted = false;
  let loopDetected = false;
  let reflectionSummary: string | undefined;

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    const stepStart = Date.now();

    // 1. Budget check
    budget.stepsUsed = stepIdx;
    const budgetCheck = isBudgetExhausted(budget);
    if (budgetCheck.exhausted) {
      budgetExhausted = true;
      runError = budgetCheck.reason;
      break;
    }

    // 2. Wall-clock timeout check
    const elapsed = Date.now() - loopState.wallClockStartMs!;
    if (runTimeoutMs > 0 && elapsed >= runTimeoutMs) {
      budgetExhausted = true;
      runError = `Run timeout after ${elapsed}ms`;
      break;
    }

    // 2b. Context window size for compaction decisions (compaction.ts handles trimming)
    const contextWindowTokens = config.contextSize || 8192;

    // 3. LLM Decision
    let decision: ToolDeciderResult;
    try {
      decision = await decider.decide({
        projectRoot: resolvedRoot,
        prompt,
        context: loopState.context,
        sessionHistory,
        enabledSkillIds: filteredSkillIds,
        previousSteps: steps,
        skills: skillDescriptors,
        toolGating,
        remainingBudget: budget.maxTokens > 0
          ? budget.maxTokens - budget.tokensUsed
          : undefined,
      });
    } catch (err) {
      runOk = false;
      runError = `LLM decision failed: ${err instanceof Error ? err.message : String(err)}`;
      break;
    }

    // Meltdown check: if global circuit breaker is in meltdown, abort early
    if (circuitBreaker.isMeltdownActive()) {
      runOk = false;
      runError = "Global circuit breaker meltdown — too many failures across tools. Aborting run.";
      break;
    }

    // Track token usage
    if (decision.tokenUsage) {
      budget.tokensUsed += decision.tokenUsage.total_tokens;
      loopState.tokensUsed =
        (loopState.tokensUsed ?? 0) + decision.tokenUsage.total_tokens;

      // Token accounting (§7)
      const warnings = tokenAccountant.recordLLMCall(
        decision.tokenUsage.prompt_tokens,
        decision.tokenUsage.completion_tokens,
        "llm-decide",
        stepIdx,
      );
      for (const w of warnings) {
        traceLogger.logTokenWarning(stepIdx, w.level, w.message);
      }
    }

    // Trace: step decision (§10)
    traceLogger.logStepDecision(stepIdx, {
      done: decision.done,
      toolCalls: decision.toolCalls.map((tc) => ({ toolId: tc.toolId, justification: tc.justification })),
      reasoning: decision.continueReasoning,
      tokenUsage: decision.tokenUsage,
    });

    // 4. If decider says done, check for early exit
    if (decision.done) {
      // Opt-in reflection before termination (enabled by default, disable with config.reflection.enabled = false)
      const reflectionEnabled = config.reflection?.enabled !== false;

      if (reflectionEnabled) {
        const remainingTokens =
          budget.maxTokens > 0 ? budget.maxTokens - budget.tokensUsed : undefined;
        const reflectionResult = await performReflection({
          prompt,
          output: decision.finalText || "",
          steps,
          llmProvider: resolvedLLM,
          config,
          metadata: {
            stepCount: stepIdx + 1,
            tokensUsed: loopState.tokensUsed ?? 0,
            toolCallCount: loopState.totalToolCalls ?? 0,
          },
          remainingBudget: remainingTokens,
        });

        reflectionSummary = reflectionResult.rawReflection;

        if (reflectionResult.shouldReplan && reflectionResult.newStrategy) {
          // Re-plan: inject new strategy into context and continue loop
          loopState.context += `\n\n# Reflection (Re-plan)\n${reflectionResult.rawReflection}\n\nNew strategy: ${reflectionResult.newStrategy}`;
          steps.push({
            stepIndex: stepIdx,
            reasoning: decision.continueReasoning,
            toolCalls: [],
            toolResults: [],
            reflection: reflectionResult.rawReflection,
            done: false,
            stepTokens: decision.tokenUsage?.total_tokens,
            durationMs: Date.now() - stepStart,
          });
          continue;
        }

        // Reflection complete (either goal achieved or low confidence) — accept model's decision
        finalOutput = decision.finalText || reflectionResult.accomplishments || "(completed)";
        steps.push({
          stepIndex: stepIdx,
          reasoning: decision.continueReasoning,
          toolCalls: [],
          toolResults: [],
          reflection: reflectionResult.rawReflection,
          done: true,
          stepTokens: decision.tokenUsage?.total_tokens,
          durationMs: Date.now() - stepStart,
        });
        break;
      }

      // No reflection — trust the model's decision directly
      finalOutput = decision.finalText || "(completed)";
      steps.push({
        stepIndex: stepIdx,
        reasoning: decision.continueReasoning,
        toolCalls: [],
        toolResults: [],
        done: true,
        stepTokens: decision.tokenUsage?.total_tokens,
        durationMs: Date.now() - stepStart,
      });
      break;
    }

    // 5. Execute tool calls
    const toolCalls = decision.toolCalls || [];
    const maxToolsPerStep = toolGating?.maxToolCalls ?? 5;
    const callsToExecute = toolCalls.slice(0, maxToolsPerStep);
    const stepToolResults: Array<{ toolId: string; output?: unknown; error?: string }> = [];
    const stepToolLogs: StepLogEntry["toolCalls"] = [];

    for (const call of callsToExecute) {
      // Loop detection check
      const loopCheck = detectToolCallLoop(
        loopState,
        call.toolId,
        call.input,
        { enabled: true },
      );

      if (loopCheck.stuck) {
        if (loopCheck.level === "critical") {
          // Circuit breaker: terminate
          loopDetected = true;
          runError = loopCheck.message;
          stepToolResults.push({
            toolId: call.toolId,
            error: loopCheck.message,
          });
          stepToolLogs.push({
            toolId: call.toolId,
            input: call.input,
            error: loopCheck.message,
          });
          break;
        }
        // Warning level: inject warning but continue
        loopState.context += `\n\n[Loop Warning] ${loopCheck.message}`;
      }

      // Record tool call (pre-execution)
      recordToolCall(loopState, call.toolId, call.input, undefined, { enabled: true });

      // Find skill
      const skill = enabledSkills.get(call.toolId);
      if (!skill) {
        stepToolResults.push({
          toolId: call.toolId,
          error: `Unknown tool: ${call.toolId}`,
        });
        stepToolLogs.push({
          toolId: call.toolId,
          input: call.input,
          error: `Unknown tool: ${call.toolId}`,
        });
        continue;
      }

      // Circuit breaker check (§8)
      const cbCheck = circuitBreaker.canExecute(call.toolId);
      if (!cbCheck.allowed) {
        traceLogger.logCircuitOpen(stepIdx, call.toolId, cbCheck.reason || "circuit open");
        stepToolResults.push({
          toolId: call.toolId,
          error: `Circuit breaker: ${cbCheck.reason}`,
        });
        stepToolLogs.push({
          toolId: call.toolId,
          input: call.input,
          error: `Circuit breaker: ${cbCheck.reason}`,
        });
        continue;
      }

      // Trace: tool call start (§10)
      traceLogger.logToolCallStart(stepIdx, call.toolId, typeof call.input === "string" ? call.input : JSON.stringify(call.input));

      // ── PreToolUse Hook (§3) ─────────────────────────────────────────
      const hooks = ctx?.hooks ?? [];
      if (hooks.length > 0) {
        const hookCheck = await checkPreToolHooks(hooks, {
          event: "PreToolUse",
          projectRoot: resolvedRoot,
          sessionId,
          toolId: call.toolId,
          toolInput: call.input as Record<string, unknown>,
          stepIndex: stepIdx,
        });

        traceLogger.logHookExecution(stepIdx, hookCheck.results || {});

        if (hookCheck.blocked) {
          stepToolResults.push({
            toolId: call.toolId,
            error: `Blocked by PreToolUse hook: ${hookCheck.reason}`,
          });
          stepToolLogs.push({
            toolId: call.toolId,
            input: call.input,
            error: `Blocked by PreToolUse hook: ${hookCheck.reason}`,
          });
          continue;
        }
      }

      // Execute with retry
      let result: ToolExecutionResult | undefined;
      let lastError: string | undefined;

      for (let attempt = 0; attempt <= budget.maxToolRetries; attempt++) {
        try {
          result = await executeTool(
            resolvedRoot,
            call.toolId,
            skill,
            call.input,
            sessionId,
            {
              timeoutMs: config.stepTimeoutMs || DEFAULT_TOOL_TIMEOUT_MS,
              llmProvider: resolvedLLM,
              executionDepth,
              toolGating,
              justification: call.justification,
              policyEngine,
              memoCache,
              permissionConfig: ctx?.permissionConfig,
              budgetFraction: budget.maxTokens > 0
                ? Math.max(0, 1 - budget.tokensUsed / budget.maxTokens)
                : 1.0,
            } as ExecuteToolOptions,
          );

          // Record outcome for loop detection
          recordToolCallOutcome(loopState, {
            toolName: call.toolId,
            toolParams: call.input,
            result: result.output,
            error: result.error,
            config: { enabled: true },
          });

          // Circuit breaker recording (§8)
          if (result.ok) {
            circuitBreaker.recordSuccess(call.toolId);
          } else if (result.error) {
            circuitBreaker.recordFailure(call.toolId, result.error);
          }

          // Trace: tool call result (§10)
          const outputStr = result.output ? (typeof result.output === "string" ? result.output : JSON.stringify(result.output)) : "";
          traceLogger.logToolCallResult(stepIdx, call.toolId, result.ok, result.log?.durationMs ?? 0, outputStr.length, result.error);

          // Token accounting for tool results (§7)
          if (outputStr) {
            tokenAccountant.recordText("tool_result", outputStr, call.toolId, stepIdx);
          }

          // Store tool result in MemoryManager (scoped memory, §3)
          if (ctx?.memoryManager && result.ok && outputStr) {
            const inputStr = typeof call.input === "string" ? call.input : JSON.stringify(call.input);
            ctx.memoryManager.storeToolResult(call.toolId, inputStr, outputStr, result.log?.durationMs ?? 0).catch(() => { });
          }

          // ── PostToolUse Hook (§3) ────────────────────────────────────────
          if (hooks.length > 0) {
            // Fire-and-forget: PostToolUse hooks don't block
            runHooks(hooks, {
              event: "PostToolUse",
              projectRoot: resolvedRoot,
              sessionId,
              toolId: call.toolId,
              toolInput: call.input as Record<string, unknown>,
              toolOutput: outputStr,
              toolError: result.error,
              stepIndex: stepIdx,
            })
              .then(res => traceLogger.logHookExecution(stepIdx, res))
              .catch(() => { }); // Non-fatal
          }

          if (result.ok || attempt >= budget.maxToolRetries) break;
          lastError = result.error;
          budget.toolRetriesUsed++;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          circuitBreaker.recordFailure(call.toolId, lastError);
          if (attempt >= budget.maxToolRetries) break;
          budget.toolRetriesUsed++;
        }
      }

      if (result) {
        stepToolResults.push({
          toolId: call.toolId,
          output: result.output,
          error: result.error,
        });
        stepToolLogs.push({
          ...result.log,
          justification: call.justification,
        });

        // Track working set
        if (workingSet && call.input) {
          const inputStr = typeof call.input === "string"
            ? call.input
            : JSON.stringify(call.input);
          const fileMatch = inputStr.match(/[\w./\\-]+\.\w{1,5}/g);
          if (fileMatch) {
            for (const f of fileMatch) workingSet.add(f);
          }
        }
      } else {
        stepToolResults.push({
          toolId: call.toolId,
          error: lastError || "Tool execution failed",
        });
        stepToolLogs.push({
          toolId: call.toolId,
          input: call.input,
          error: lastError || "Tool execution failed",
        });
      }

      loopState.totalToolCalls = (loopState.totalToolCalls ?? 0) + 1;
    }

    // If loop detection triggered critical, break
    if (loopDetected) break;

    // 6. Record step
    steps.push({
      stepIndex: stepIdx,
      reasoning: decision.continueReasoning,
      toolCalls: stepToolLogs,
      toolResults: stepToolResults.map((r) => ({
        toolId: r.toolId,
        output: r.output,
        error: r.error,
      })),
      done: false,
      stepTokens: decision.tokenUsage?.total_tokens,
      durationMs: Date.now() - stepStart,
    });

    // 7. Update context with tool results (OpenClaw-style: per-result budget, truncate head+suffix)
    const maxCharsPerResult = maxToolResultChars(contextWindowTokens);
    const toolResultsSummary = stepToolResults
      .map((r) => {
        if (r.error) return `[${r.toolId}] Error: ${r.error}`;
        const raw =
          typeof r.output === "string"
            ? r.output
            : JSON.stringify(r.output) ?? "";
        const outStr = raw.length <= maxCharsPerResult
          ? raw
          : truncateToolResultText(raw, maxCharsPerResult);
        return `[${r.toolId}] ${outStr}`;
      })
      .join("\n");

    loopState.context += `\n\n# Step ${stepIdx + 1} Results\n${toolResultsSummary}`;

    // 8. In-Loop Auto-Compaction (Phase 2)
    // Check if compaction is needed based on context size and step interval.
    // Uses three escalating strategies: tool pruning → step collapse → LLM summarization.
    const contextUsageChars = loopState.context.length;
    if (
      shouldCompact(contextUsageChars, contextWindowTokens, stepIdx, COMPACTION_INTERVAL_STEPS)
      || isNearingBudgetLimit(budget)
    ) {
      const compactionResult = await compactLoopContext({
        context: loopState.context,
        contextWindowTokens,
        steps,
        currentStepIndex: stepIdx,
        llmProvider: resolvedLLM,
        tokenAccountant,
        originalPrompt: prompt,
      });

      if (compactionResult.strategy !== "none") {
        loopState.context = compactionResult.compactedContext;

        // Trace: compression event (§10)
        traceLogger.logContextCompression(
          stepIdx,
          compactionResult.originalChars,
          compactionResult.compactedChars,
          compactionResult.strategy,
        );
      }

      // Safety Rule 1: Token enforcement check (§9)
      assertTokenBudget(resolvedRoot, budget.tokensUsed, budget.maxTokens, "loop-context");
    }

    // Trace: token update (§10)
    traceLogger.logTokenUpdate(stepIdx, tokenAccountant.getTotalUsed(), budget.maxTokens, tokenAccountant.getStatus().breakdown);

    // Token exhaustion check (§7)
    if (tokenAccountant.isExhausted()) {
      budgetExhausted = true;
      runError = `Token budget exhausted (${tokenAccountant.getTotalUsed()} tokens used of ${budget.maxTokens} budget).`;
      traceLogger.logError(stepIdx, runError, "token-accountant");
      break;
    }
  }

  // ─── Post-Loop: Final Reflection (if loop exhausted without decision) ──

  if (!finalOutput && !runError) {
    // Ran out of steps without explicit completion
    const lastStep = steps[steps.length - 1];
    const lastReasoning = lastStep?.reasoning || "";
    const lastResults = lastStep?.toolResults?.map((r) =>
      r.error ? `Error: ${r.error}` : String(r.output).slice(0, 200),
    ).join("; ") || "";

    finalOutput = lastReasoning || lastResults || "(Run completed without explicit output)";

    // Post-loop reflection (opt-in, same as in-loop)
    const postReflectionEnabled = config.reflection?.enabled !== false;
    if (postReflectionEnabled) {
      try {
        const remainingTokens =
          budget.maxTokens > 0 ? budget.maxTokens - budget.tokensUsed : undefined;
        const reflection = await performReflection({
          prompt,
          output: finalOutput,
          steps,
          llmProvider: resolvedLLM,
          config,
          metadata: {
            stepCount: steps.length,
            tokensUsed: loopState.tokensUsed ?? 0,
            toolCallCount: loopState.totalToolCalls ?? 0,
          },
          remainingBudget: remainingTokens,
        });
        reflectionSummary = assertReflectionVerbosity(resolvedRoot, reflection.rawReflection, 4000);
        if (!reflection.goalCompleted) {
          finalOutput += `\n\n(Note: Reflection indicates goal may be incomplete. ${reflection.gaps || ""})`;
        }
      } catch {
        // Reflection failure is non-fatal
      }
    }
  }

  // ─── Memory: Record interaction ────────────────────────────────────

  try {
    await writeShortTerm(
      resolvedRoot,
      `Task: ${prompt.slice(0, 200)}\nOutcome: ${(finalOutput || runError || "").slice(0, 300)}\nSteps: ${steps.length}`,
    );
  } catch {
    // Non-fatal
  }

  // ─── Update working set ────────────────────────────────────────────

  if (workingSet) {
    loopState.workingSetPaths = workingSet.toArray();
  }

  // ─── Log interaction ────────────────────────────────────────────────

  try {
    await logInteraction(resolvedRoot, {
      timestamp: new Date().toISOString(),
      sessionId,
      runId,
      userInput: prompt,
      reasoning: steps[0]?.reasoning,
      toolCalls: steps.flatMap((s) => s.toolCalls),
      finalOutput: finalOutput || undefined,
      error: runError,
      metadata: {
        tier: 2,
        stepsTaken: steps.length,
        tokensUsed: loopState.tokensUsed,
        toolCallCount: loopState.totalToolCalls,
        budgetExhausted,
        loopDetected,
      },
      steps,
      messages: sessionHistory,
    });
  } catch {
    // Logging failure is non-fatal
  }

  // ─── Post-Run: Hallucination Detection ──────────────────────────────

  const hallucinationWarnings = detectHallucinatedResults(steps);
  if (hallucinationWarnings.length > 0) {
    console.warn(`[PhaseZero] Hallucination warnings:\n${hallucinationWarnings.join("\n")}`);
  }

  // ─── Post-Run: Auto-store completed goals to memory ────────────────

  if (runOk && !runError && finalOutput) {
    try {
      const memoryEntry = extractCompletionMemory(prompt, finalOutput, 0.8);
      if (memoryEntry) {
        await writeShortTerm(resolvedRoot, `[auto] ${memoryEntry.content.slice(0, 300)}`);
      }
    } catch {
      // Non-fatal
    }
  }

  // ─── Post-Run: Persist memo stats ──────────────────────────────────

  await memoCache.persistStats().catch(() => { });
  // Only reset policy counters if we own the engine (no RuntimeContext)
  if (!ctx) policyEngine.resetRunCounters();

  // ─── Post-Run: Interaction Report (§6) ─────────────────────────────

  try {
    await logInteractionReport(resolvedRoot, {
      runId,
      timestamp: new Date().toISOString(),
      userInput: prompt.slice(0, 500),
      totalSteps: steps.length,
      totalToolCalls: loopState.totalToolCalls ?? 0,
      totalTokens: loopState.tokensUsed ?? 0,
      durationMs: Date.now() - budget.startTimeMs,
      outcome: runError
        ? "error"
        : budgetExhausted
          ? "budget_exhausted"
          : loopDetected
            ? "loop_detected"
            : "success",
      subAgentsSpawned: 0,
      memoryWriteCount: 0,
      policyViolationCount: policyEngine.getViolationCount(),
      circuitBreakerTrips: circuitBreaker.getAllOpenCircuits().length,
    });
  } catch {
    // Non-fatal
  }

  // ─── Post-Run: Circuit Breaker Persistence (§8) ────────────────────

  await circuitBreaker.persistRecoverySummary().catch(() => { });

  // ─── Post-Run: Final Safety Checks (§9) ────────────────────────────

  runSafetyChecks({
    projectRoot: resolvedRoot,
    tokensUsed: loopState.tokensUsed,
    tokenBudget: budget.maxTokens,
    subsystem: "runLoop-final",
    subAgentDepth: executionDepth,
    maxSubAgentDepth: config.policy?.maxSubAgentDepth ?? 3,
  });

  // ─── Post-Run: Finalize Trace + Token Log (§10 + §7) ───────────────

  traceLogger.logCompletion(
    steps.length,
    runOk && !runError,
    steps.length,
    loopState.tokensUsed ?? 0,
    loopState.totalToolCalls ?? 0,
    Date.now() - budget.startTimeMs,
  );

  await Promise.allSettled([
    traceLogger.finalize(),
    tokenAccountant.persistLog(resolvedRoot, runId),
  ]);

  return {
    ok: runOk && !runError,
    output: finalOutput || undefined,
    error: runError,
    tokensUsed: loopState.tokensUsed,
    stepsTaken: steps.length,
    steps,
    workingSetPaths: loopState.workingSetPaths,
    budgetExhausted,
    loopDetected,
    reflectionSummary,
  };
}
