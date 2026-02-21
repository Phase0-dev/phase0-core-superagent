/**
 * Reflection engine: mandatory LLM-driven reflection before run termination.
 * Evaluates goal completion, considers errors and loop detection results,
 * can trigger re-plan with a new strategy. OpenClaw-level cognitive stability.
 */
import type { LLMProvider } from "../../llm/provider.js";
import type { ReflectionResult, StepLogEntry } from "./types.js";
export interface PerformReflectionParams {
    llmProvider: LLMProvider;
    originalPrompt: string;
    steps: StepLogEntry[];
    finalOutput: string;
    /** How many re-plans have already happened this run. */
    replanCount: number;
    /** Maximum allowed re-plans before forcing termination. */
    maxReplans: number;
    /** Any loop detection messages that fired. */
    loopWarnings: string[];
    /** Total tokens used so far. */
    tokensUsed: number;
    /** Token budget (0 = unlimited). */
    tokenBudget: number;
}
/**
 * Perform mandatory reflection before run termination.
 * Returns a ReflectionResult that may trigger re-plan.
 */
export declare function performReflection(params: PerformReflectionParams): Promise<ReflectionResult>;
/**
 * Perform a lightweight reflection without LLM (fallback).
 * Uses heuristics based on step results.
 */
export declare function performHeuristicReflection(steps: StepLogEntry[], loopWarnings: string[]): ReflectionResult;
