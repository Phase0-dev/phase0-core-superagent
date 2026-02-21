/**
 * Tool decider: produces tool calls and done/finalText. Default implementation is heuristic;
 * replace with an LLM-driven decider for model-driven tool selection (Open Claw-level).
 */
import type { ToolDecider } from "./types.js";
/**
 * Heuristic decider: keyword-based tool selection; considers previous step errors and step count.
 * Use a custom ToolDecider (e.g. LLM that returns structured tool_calls) for production.
 */
export declare const heuristicToolDecider: ToolDecider;
