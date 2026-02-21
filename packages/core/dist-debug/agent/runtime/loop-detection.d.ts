import type { LoopState, ToolLoopDetectionConfig } from "./types.js";
export type LoopDetectorKind = "generic_repeat" | "known_poll_no_progress" | "global_circuit_breaker" | "ping_pong";
export type LoopDetectionResult = {
    stuck: false;
} | {
    stuck: true;
    level: "warning" | "critical";
    detector: LoopDetectorKind;
    count: number;
    message: string;
    pairedToolName?: string;
    warningKey?: string;
};
export declare const TOOL_CALL_HISTORY_SIZE = 30;
export declare const WARNING_THRESHOLD = 10;
export declare const CRITICAL_THRESHOLD = 20;
export declare const GLOBAL_CIRCUIT_BREAKER_THRESHOLD = 30;
export declare function hashToolCall(toolName: string, params: unknown): string;
export declare function detectToolCallLoop(state: LoopState, toolName: string, params: unknown, config?: ToolLoopDetectionConfig): LoopDetectionResult;
export declare function recordToolCall(state: LoopState, toolName: string, params: unknown, toolCallId?: string, config?: ToolLoopDetectionConfig): void;
export declare function recordToolCallOutcome(state: LoopState, params: {
    toolName: string;
    toolParams: unknown;
    toolCallId?: string;
    result?: unknown;
    error?: unknown;
    config?: ToolLoopDetectionConfig;
}): void;
