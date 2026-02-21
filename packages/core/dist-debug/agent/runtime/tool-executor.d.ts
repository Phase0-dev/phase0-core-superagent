/**
 * Tool execution framework: skills declare input/output, are callable dynamically,
 * and all execution is logged. Per-tool timeout and output truncation (Open Claw-level).
 */
import type { SkillDescriptor } from "../../skills/types.js";
import type { ToolCallLog } from "./types.js";
export declare const DEFAULT_TOOL_TIMEOUT_MS = 60000;
export declare const MAX_TOOL_OUTPUT_CHARS = 10000;
export interface ToolExecutionResult {
    ok: boolean;
    output?: unknown;
    error?: string;
    durationMs: number;
    log: ToolCallLog;
}
export interface ExecuteToolOptions {
    timeoutMs?: number;
    llmProvider?: import("../../llm/provider.js").LLMProvider;
}
/**
 * Execute a skill/tool by id with given input. Optional per-tool timeout;
 * output and log output are truncated to avoid unbounded size.
 */
export declare function executeTool(projectRoot: string, skillId: string, skill: SkillDescriptor, input: {
    prompt: string;
    options?: Record<string, unknown>;
}, sessionId?: string, options?: ExecuteToolOptions): Promise<ToolExecutionResult>;
export interface ExecuteToolsOptions {
    timeoutMsPerTool?: number;
    llmProvider?: import("../../llm/provider.js").LLMProvider;
}
/**
 * Execute multiple tools in sequence and return all results plus combined log.
 */
export declare function executeTools(projectRoot: string, skills: Map<string, SkillDescriptor>, calls: Array<{
    toolId: string;
    input: {
        prompt: string;
        options?: Record<string, unknown>;
    };
}>, sessionId?: string, options?: ExecuteToolsOptions): Promise<{
    results: ToolExecutionResult[];
    logs: ToolCallLog[];
}>;
