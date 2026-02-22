/**
 * Skill contract: each skill has id, name, description, and optional run(args).
 * Skills are code-generation, documentation, GitHub workflow, etc.
 */

/** JSON Schema-like shape for tool input validation (allows nested objects). */
export interface SkillInputSchema {
  type?: string;
  properties?: Record<string, {
    type?: string;
    description?: string;
    enum?: string[];
    items?: unknown;
    properties?: Record<string, unknown>;
  }>;
  required?: string[];
}

export interface SkillDescriptor {
  id: string;
  name: string;
  description: string;
  /** Grouping for documentation and policy (e.g., 'core', 'github', 'filesystem'). */
  group?: string;
  /** Risk level for policy enforcement. Default 'safe'. */
  riskLevel?: "safe" | "side-effect" | "dangerous" | "critical";
  /** Estimate of token usage for tool description/schema. */
  tokenEstimate?: number;
  /** Optional JSON Schema for tool input (prompt, options). */
  schema?: SkillInputSchema;
  /** Optional execution. Args can include projectRoot, prompt, options. */
  run?(args: SkillRunArgs): Promise<SkillResult>;
}

export interface SkillRunArgs {
  projectRoot: string;
  prompt: string;
  options?: Record<string, unknown>;
  llmProvider?: import("../../llm/provider.js").LLMProvider;
  /** Execution depth (0 = top-level). Set by runtime for hierarchy control. */
  executionDepth?: number;
  /** Shared memory manager from RuntimeContext. Memory tools should prefer this over creating a new one. */
  memoryManager?: import("../../agent/memory/manager.js").MemoryManager;
}

export interface SkillResult {
  ok: boolean;
  output?: string;
  error?: string;
  /** Structured execution metadata. */
  usage?: {
    /** Token count estimate. */
    tokens?: number;
    /** Execution duration in ms. */
    durationMs?: number;
    /** Output size in bytes. */
    outputSize?: number;
  };
}
