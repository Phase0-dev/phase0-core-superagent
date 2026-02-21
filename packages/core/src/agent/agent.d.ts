/**
 * Agent base: directory-aware, uses full runtime (context, memory, loop, tools).
 * No file access outside projectRoot (documented).
 */
import type { PhaseZeroConfig } from "../config/schema.js";
export interface AgentRunOptions {
    skillId?: string;
    sessionId?: string;
}
export interface AgentRunResult {
    ok: boolean;
    output?: string;
    error?: string;
}
/** Agent is given projectRoot and passes it to runtime; no file access outside project without explicit permission. */
export declare class Agent {
    private readonly projectRoot;
    private readonly config;
    constructor(projectRoot: string, config: PhaseZeroConfig);
    /** Run the full agent loop: context build, reason, tools, reflect, output; log and update memory. */
    run(prompt: string, options?: AgentRunOptions): Promise<AgentRunResult>;
}
/** Create an agent for the given project root and config. */
export declare function createAgent(projectRoot: string, config: PhaseZeroConfig): Agent;
