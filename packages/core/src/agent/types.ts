/**
 * Shared types for agent runtime: interaction logs, tool calls, context chunks,
 * session transcript, pluggable tool decider, sub-agent hierarchy, and budget tracking.
 *
 * Production-grade type system aligned with OpenClaw's session state model:
 *   - Full token/step budget tracking
 *   - Sub-agent isolation types
 *   - Tool gating types
 *   - Compaction metadata
 *   - Working set integration
 */

// ─── Interaction & Logging ───────────────────────────────────────────────────

export interface InteractionLogEntry {
  timestamp: string;
  sessionId?: string;
  runId?: string;
  userInput: string;
  reasoning?: string;
  toolCalls?: ToolCallLog[];
  finalOutput?: string;
  error?: string;
  metadata?: Record<string, unknown>;
  /** Full run reconstruction: steps and message history. */
  steps?: StepLogEntry[];
  messages?: TranscriptMessage[];
}

export interface StepLogEntry {
  stepIndex: number;
  reasoning?: string;
  toolCalls: ToolCallLog[];
  toolResults: Array<{ toolId: string; output?: unknown; error?: string }>;
  reflection?: string;
  done: boolean;
  /** Token usage for this step. */
  stepTokens?: number;
  /** Wall-clock duration of this step in ms. */
  durationMs?: number;
}

export interface ToolCallLog {
  toolId: string;
  input: unknown;
  output?: unknown;
  error?: string;
  durationMs?: number;
  /** Tool call justification (why was this tool chosen). */
  justification?: string;
  /** Retry attempt index (0-based). */
  retryAttempt?: number;
}

// ─── Tool Schema & Gating ────────────────────────────────────────────────────

export interface ToolSchema {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputDescription?: string;
  /** Whether this tool mutates state (files, processes, etc). */
  isMutating?: boolean;
  /** Maximum concurrent invocations of this tool. */
  maxConcurrency?: number;
}

/** Tool gating: justification + restriction per execution role. */
export interface ToolGatingPolicy {
  /** Tools allowed at this execution level. Empty = all allowed. */
  allowedTools?: string[];
  /** Tools explicitly blocked at this execution level. */
  blockedTools?: string[];
  /** Whether tool calls require justification. */
  requireJustification?: boolean;
  /** Max total tool calls per run. */
  maxToolCalls?: number;
  /** Max retries per individual tool. */
  maxRetriesPerTool?: number;
}

// ─── Context System ──────────────────────────────────────────────────────────

export interface ContextChunk {
  source: "SOUL" | "IDENTITY" | "USER" | "MEMORY" | "AGENTS" | "TOOLS" | "LOG" | "TASK" | "SESSION" | "RETRIEVED" | "WORKING_SET" | "COMPACTION_SUMMARY";
  content: string;
  estimatedTokens: number;
  priority: number;
  /** Whether this chunk has changed since last context build. */
  dirty?: boolean;
  /** Cache key for avoiding re-computation. */
  cacheKey?: string;
}

// ─── Loop Detection ──────────────────────────────────────────────────────────

export interface LoopToolCallHistoryEntry {
  toolName: string;
  argsHash: string;
  toolCallId?: string;
  resultHash?: string;
  timestamp: number;
}

export interface ToolLoopDetectionConfig {
  enabled?: boolean;
  historySize?: number;
  warningThreshold?: number;
  criticalThreshold?: number;
  globalCircuitBreakerThreshold?: number;
  detectors?: {
    genericRepeat?: boolean;
    knownPollNoProgress?: boolean;
    pingPong?: boolean;
  };
}

// ─── Loop State ──────────────────────────────────────────────────────────────

export interface LoopState {
  prompt: string;
  context: string;
  reasoning: string;
  toolCalls: Array<{ toolId: string; input: unknown }>;
  toolResults: Array<{ toolId: string; output: unknown; error?: string }>;
  reflection: string;
  finalOutput: string;
  stepCount?: number;
  steps?: Array<{ reasoning: string; toolCalls: unknown[]; results: unknown[]; reflection: string }>;
  toolCallHistory?: LoopToolCallHistoryEntry[];
  /** Cumulative token usage across all LLM calls in this run. */
  tokensUsed?: number;
  /** Max token budget for the entire run. 0 = unlimited. */
  tokenBudget?: number;
  /** ISO timestamp when this run started (for active-task memory protection). */
  runStartedAt?: string;
  /** Active working set: file paths touched during this run. */
  workingSetPaths?: string[];
  /** Total tool calls executed across all steps. */
  totalToolCalls?: number;
  /** Wall-clock start time for run-level timeout tracking. */
  wallClockStartMs?: number;
  /** Compaction summary from prior history (if context was compacted). */
  compactionSummary?: string;
}

// ─── Session Transcript ──────────────────────────────────────────────────────

/** Transcript message for session history (user/assistant/tool). */
export interface TranscriptMessage {
  role: "user" | "assistant" | "toolResult" | "system";
  content: string;
  timestamp: string;
  toolName?: string;
  toolCallId?: string;
  /** Token count estimate for this message. */
  estimatedTokens?: number;
}

// ─── Tool Decider ────────────────────────────────────────────────────────────

/** Pluggable tool decider: model-driven tool selection (LLM returns tool calls). */
export interface ToolDeciderResult {
  toolCalls: Array<{ toolId: string; input: { prompt: string; options?: Record<string, unknown> }; justification?: string }>;
  continueReasoning?: string;
  done: boolean;
  finalText?: string;
  /** If true, reflection was explicitly performed by the decider. */
  reflectionPerformed?: boolean;
  /** Token usage for this decide call. */
  tokenUsage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
}

export interface ToolDecider {
  decide(params: {
    projectRoot: string;
    prompt: string;
    context: string;
    sessionHistory: TranscriptMessage[];
    enabledSkillIds: string[];
    previousSteps: StepLogEntry[];
    skills: import("../skills/registry/types.js").SkillDescriptor[];
    /** Tool gating policy for this execution. */
    toolGating?: ToolGatingPolicy;
    /** Remaining token budget (for budget-aware decisions). */
    remainingBudget?: number;
  }): Promise<ToolDeciderResult>;
}

// ─── Reflection ──────────────────────────────────────────────────────────────

/** Result of a mandatory reflection step before run termination. */
export interface ReflectionResult {
  /** Whether the original goal appears to be fully accomplished. */
  goalCompleted: boolean;
  /** Whether the agent should re-plan and continue with a different strategy. */
  shouldReplan: boolean;
  /** Summary of what was accomplished. */
  accomplishments: string;
  /** What is still missing or incomplete. */
  gaps: string;
  /** If shouldReplan, the new strategy to try. */
  newStrategy?: string;
  /** Confidence in goal completion (0.0 - 1.0). */
  confidence: number;
  /** Raw reflection text for logging. */
  rawReflection: string;
  /** Whether stalled reasoning was detected. */
  stalledReasoning?: boolean;
  /** Whether tool misuse was detected. */
  toolMisuse?: boolean;
  /** Whether missing information was detected. */
  missingInfo?: boolean;
}

// ─── Sub-Agent Hierarchy ─────────────────────────────────────────────────────

/** Sub-agent spawn configuration for isolated hierarchical execution. */
export interface SubAgentConfig {
  /** Unique ID for this sub-agent. */
  agentId: string;
  /** Purpose/role description for scoped execution. */
  role: string;
  /** Scoped task prompt for the sub-agent. */
  task: string;
  /** Tool restrictions for this sub-agent. */
  toolGating: ToolGatingPolicy;
  /** Maximum steps this sub-agent can take. */
  maxSteps: number;
  /** Token budget allocated to this sub-agent. */
  tokenBudget: number;
  /** Execution depth (incremented from parent). */
  depth: number;
  /** Parent run ID for result integration. */
  parentRunId: string;
  /** Isolated context: sub-agent gets only what's passed, not full project context. */
  scopedContext?: string;
}

/** Structured result from a sub-agent execution. */
export interface SubAgentResult {
  agentId: string;
  ok: boolean;
  output: string;
  error?: string;
  /** Structured findings for parent integration. */
  findings?: string[];
  /** Files modified by this sub-agent. */
  modifiedFiles?: string[];
  /** Tokens consumed by this sub-agent. */
  tokensUsed: number;
  /** Steps taken by this sub-agent. */
  stepsTaken: number;
}

// ─── Budget Tracking ─────────────────────────────────────────────────────────

/** Comprehensive budget state for a run. */
export interface BudgetState {
  /** Maximum tokens allowed for the entire run. 0 = unlimited. */
  maxTokens: number;
  /** Tokens consumed so far. */
  tokensUsed: number;
  /** Maximum steps allowed. */
  maxSteps: number;
  /** Steps executed so far. */
  stepsUsed: number;
  /** Maximum tool retries allowed across entire run. */
  maxToolRetries: number;
  /** Tool retries consumed so far. */
  toolRetriesUsed: number;
  /** Wall-clock start time (epoch ms). */
  startTimeMs: number;
  /** Wall-clock limit in ms. 0 = no limit. */
  wallClockLimitMs: number;
}

/** Check if any budget dimension is exhausted. */
export function isBudgetExhausted(budget: BudgetState): { exhausted: boolean; reason?: string } {
  if (budget.maxTokens > 0 && budget.tokensUsed >= budget.maxTokens) {
    return { exhausted: true, reason: `Token budget exhausted (${budget.tokensUsed}/${budget.maxTokens})` };
  }
  if (budget.stepsUsed >= budget.maxSteps) {
    return { exhausted: true, reason: `Step limit reached (${budget.stepsUsed}/${budget.maxSteps})` };
  }
  if (budget.wallClockLimitMs > 0) {
    const elapsed = Date.now() - budget.startTimeMs;
    if (elapsed >= budget.wallClockLimitMs) {
      return { exhausted: true, reason: `Wall-clock timeout (${elapsed}ms/${budget.wallClockLimitMs}ms)` };
    }
  }
  return { exhausted: false };
}

/** Check if approaching budget limits (triggers adaptive behavior). */
export function isNearingBudgetLimit(budget: BudgetState): boolean {
  if (budget.maxSteps > 0) {
    if (budget.stepsUsed / budget.maxSteps >= 0.8) {
      return true;
    }
  }
  return false;
}

/** Get remaining budget as a fraction (0-1). */
export function remainingBudgetFraction(budget: BudgetState): number {
  const fractions: number[] = [];
  if (budget.maxTokens > 0) {
    fractions.push(Math.max(0, 1 - budget.tokensUsed / budget.maxTokens));
  }
  if (budget.maxSteps > 0) {
    fractions.push(Math.max(0, 1 - budget.stepsUsed / budget.maxSteps));
  }
  if (budget.wallClockLimitMs > 0) {
    const elapsed = Date.now() - budget.startTimeMs;
    fractions.push(Math.max(0, 1 - elapsed / budget.wallClockLimitMs));
  }
  return fractions.length > 0 ? Math.min(...fractions) : 1;
}

// ─── Compaction Types (OpenClaw-aligned) ─────────────────────────────────────

/** Context window compaction: summarize old history to stay within budget. */
export interface CompactionResult {
  /** Compacted summary of dropped messages. */
  summary: string;
  /** Number of messages that were compacted. */
  compactedCount: number;
  /** Token estimate of compacted content. */
  compactedTokens: number;
  /** Messages retained after compaction. */
  retainedMessages: TranscriptMessage[];
}

/** Compaction configuration. */
export interface CompactionConfig {
  /** Maximum share of context window for history (0-1). Default 0.5. */
  maxHistoryShare?: number;
  /** Minimum messages before compaction kicks in. */
  minMessagesForCompaction?: number;
  /** Whether to use LLM for summarization (vs. just dropping). */
  useLLMSummarization?: boolean;
}
