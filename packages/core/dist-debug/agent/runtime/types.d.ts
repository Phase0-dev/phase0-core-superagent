/**
 * Shared types for agent runtime: interaction logs, tool calls, context chunks,
 * session transcript, and pluggable tool decider (model-driven).
 */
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
    toolResults: Array<{
        toolId: string;
        output?: unknown;
        error?: string;
    }>;
    reflection?: string;
    done: boolean;
}
export interface ToolCallLog {
    toolId: string;
    input: unknown;
    output?: unknown;
    error?: string;
    durationMs?: number;
}
export interface ToolSchema {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    outputDescription?: string;
}
export interface ContextChunk {
    source: "SOUL" | "IDENTITY" | "USER" | "MEMORY" | "AGENTS" | "LOG" | "TASK" | "SESSION";
    content: string;
    estimatedTokens: number;
    priority: number;
}
export interface LoopToolCallHistoryEntry {
    toolName: string;
    argsHash: string;
    toolCallId?: string;
    resultHash?: string;
    timestamp: number;
}
export interface LoopState {
    prompt: string;
    context: string;
    reasoning: string;
    toolCalls: Array<{
        toolId: string;
        input: unknown;
    }>;
    toolResults: Array<{
        toolId: string;
        output: unknown;
        error?: string;
    }>;
    reflection: string;
    finalOutput: string;
    stepCount?: number;
    steps?: Array<{
        reasoning: string;
        toolCalls: unknown[];
        results: unknown[];
        reflection: string;
    }>;
    toolCallHistory?: LoopToolCallHistoryEntry[];
    /** Cumulative token usage across all LLM calls in this run. */
    tokensUsed?: number;
    /** Max token budget for the entire run. 0 = unlimited. */
    tokenBudget?: number;
    /** ISO timestamp when this run started (for active-task memory protection). */
    runStartedAt?: string;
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
/** Transcript message for session history (user/assistant/tool). */
export interface TranscriptMessage {
    role: "user" | "assistant" | "toolResult";
    content: string;
    timestamp: string;
    toolName?: string;
    toolCallId?: string;
}
/** Pluggable tool decider: model-driven tool selection (LLM returns tool calls). */
export interface ToolDeciderResult {
    toolCalls: Array<{
        toolId: string;
        input: {
            prompt: string;
            options?: Record<string, unknown>;
        };
    }>;
    continueReasoning?: string;
    done: boolean;
    finalText?: string;
    /** If true, reflection was explicitly performed by the decider. */
    reflectionPerformed?: boolean;
}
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
}
export interface ToolDecider {
    decide(params: {
        projectRoot: string;
        prompt: string;
        context: string;
        sessionHistory: TranscriptMessage[];
        enabledSkillIds: string[];
        previousSteps: StepLogEntry[];
        skills: import("../../skills/types.js").SkillDescriptor[];
    }): Promise<ToolDeciderResult>;
}
