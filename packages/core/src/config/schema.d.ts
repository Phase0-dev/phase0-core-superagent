/**
 * PhaseZero config schema: TypeScript types for project name, GitHub repo,
 * agent power level, skills toggles, context size, server port.
 */
export type AgentPowerLevel = "low" | "medium" | "high";
export interface PhaseZeroConfig {
    /** Project root directory (set by link-project or new-project). */
    projectRoot?: string;
    projectName: string;
    githubRepo: string;
    agentPowerLevel: AgentPowerLevel;
    /** Skill id -> enabled. Omitted or true = enabled. */
    skillsEnabled: Record<string, boolean>;
    contextSize: number;
    /** Max chars per bootstrap file before truncation (head+tail). */
    bootstrapMaxChars?: number;
    /** Max total chars across all bootstrap/injected context. */
    bootstrapTotalMaxChars?: number;
    /** Max reasoning steps per run (reason -> tools -> reflect). */
    maxLoopSteps?: number;
    /** Max conversation turns to load into context (user+assistant pairs). */
    sessionHistoryTurns?: number;
    /** Run timeout in ms (whole run). 0 = no limit. */
    runTimeoutMs?: number;
    /** Per-step timeout in ms (decide + execute). 0 = no limit. */
    stepTimeoutMs?: number;
    /** Max prompt length in chars; longer prompts are truncated. */
    maxPromptChars?: number;
    /** Max total LLM tokens per run. 0 = unlimited. */
    maxTokenBudget?: number;
    /** Reflection configuration. */
    reflection?: {
        enabled?: boolean;
    };
    /** Auto-memory configuration. */
    autoMemory?: {
        enabled?: boolean;
    };
    server: {
        port: number;
    };
    llm?: {
        provider: "openai" | "anthropic" | "ollama" | string;
        baseUrl?: string;
        apiKey?: string;
        model?: string;
        timeoutMs?: number;
    };
}
export declare const DEFAULT_CONFIG: PhaseZeroConfig;
