import type { PhaseZeroConfig } from "../../config/schema.js";
import type { LoopState, ToolDecider, ReflectionResult } from "./types.js";
import type { LLMProvider } from "../../llm/provider.js";
export interface RunLoopOptions {
    projectRoot: string;
    config: PhaseZeroConfig;
    prompt: string;
    sessionId?: string;
    /** Pluggable tool decider; defaults to heuristic. Use LLM-driven decider for model-driven tools. */
    toolDecider?: ToolDecider;
    llmProvider?: LLMProvider;
}
export interface RunLoopResult {
    ok: boolean;
    output: string;
    error?: string;
    state: LoopState;
    runId?: string;
    /** Reflection result from mandatory pre-termination reflection. */
    reflection?: ReflectionResult;
    /** Total tokens consumed across all LLM calls. */
    tokensUsed?: number;
}
/**
 * Multi-step loop with mandatory reflection and re-plan support.
 * Flow: build context → (decide → execute → record) × N → reflect → maybe re-plan → finalize.
 */
export declare function runLoop(options: RunLoopOptions): Promise<RunLoopResult>;
export declare function maybeCompressMemory(projectRoot: string): Promise<number>;
export declare function ensureRuntimeMemory(projectRoot: string): Promise<void>;
export declare function runBootstrapCycle(projectRoot: string): Promise<void>;
