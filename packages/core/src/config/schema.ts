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
  /** Compress memory every N runs (0 = never). */
  compressMemoryEveryRuns?: number;
  /** Override execution tier: auto, 0, 1, or 2. */
  executionTier?: "auto" | "0" | "1" | "2";
  /** Complexity detection for routing. */
  complexityDetection?: {
    useSmallModelFallback?: boolean;
    smallModelProvider?: string;
    smallModelId?: string;
  };
  /** Retrieval-based context (codebase). */
  retrievalEnabled?: boolean;
  retrievalTopK?: number;
  retrievalCharBudget?: number;
  /** Budget limits. */
  /** Hierarchy. */
  maxSubAgentDepth?: number;
  server: {
    port: number;
  };
  llm?: {
    provider: "openai" | "anthropic" | "ollama" | string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    timeoutMs?: number;
    /** Embedding model for semantic memory. */
    embeddingModel?: string;
  };
  /** Reflection configuration. */
  reflection?: {
    /** Whether reflection runs before model termination. Default: true. */
    enabled?: boolean;
  };
  /** Auto-memory configuration (MEMORY.md write-back). */
  autoMemory?: {
    /** Whether auto-memory is enabled. Default: true. */
    enabled?: boolean;
  };
  /** Policy configuration. */
  policy?: {
    /** Tool IDs classified as dangerous. */
    dangerousTools?: string[];
    /** Tool IDs completely blocked. */
    blockedTools?: string[];
    /** Max sub-agent depth. */
    maxSubAgentDepth?: number;
    /** Max memory writes per run. */
    maxMemoryWritesPerRun?: number;
    /** Max memory injection as % of context window. */
    maxMemoryInjectionPct?: number;
    /** Budget fraction below which dangerous tools are blocked. */
    dangerousBudgetThreshold?: number;
    /** Risk levels requiring justification. */
    justificationRequired?: string[];
  };
}

export const DEFAULT_CONFIG: PhaseZeroConfig = {
  projectRoot: undefined,
  projectName: "",
  githubRepo: "",
  agentPowerLevel: "medium",
  skillsEnabled: {},
  contextSize: 8192,
  bootstrapMaxChars: 20_000,
  bootstrapTotalMaxChars: 150_000,
  maxLoopSteps: 10,
  sessionHistoryTurns: 20,
  runTimeoutMs: 0,
  stepTimeoutMs: 0,
  maxPromptChars: 100_000,
  maxTokenBudget: 0,
  server: { port: 38789 },
  llm: {
    provider: "openai",
    model: "gpt-4-turbo-preview",
    embeddingModel: "text-embedding-3-small",
  },
  policy: {
    dangerousTools: [],
    blockedTools: [],
    maxSubAgentDepth: 3,
    maxMemoryWritesPerRun: 20,
    maxMemoryInjectionPct: 30,
    dangerousBudgetThreshold: 0.15,
    justificationRequired: ["dangerous", "critical"],
  },
};
