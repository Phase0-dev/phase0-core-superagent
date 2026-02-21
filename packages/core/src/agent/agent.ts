/**
 * Agent base: directory-aware, uses full runtime (context, memory, loop, tools).
 * No file access outside projectRoot (documented).
 *
 * Uses ExecutionController for three-tier routing:
 * Tier 0 = direct response, Tier 1 = lightweight structured, Tier 2 = full agent loop.
 */
import type { PhaseZeroConfig } from "../config/schema.js";
import { runWithController } from "./controller/execution-controller.js";
import type { ExecutionTier } from "./controller/complexity-router.js";
import { loadSession } from "./memory/session.js";

export interface AgentRunOptions {
  skillId?: string;
  sessionId?: string;
  /** Force full agentic mode even for simple prompts (deprecated: use forceTier: 2) */
  forceAgentic?: boolean;
  /** Force a specific execution tier: 0, 1, or 2. Bypasses routing. */
  forceTier?: ExecutionTier;
}

export interface AgentRunResult {
  ok: boolean;
  output?: string;
  error?: string;
  /** Execution tier used: 0=direct, 1=lightweight, 2=full agent */
  tier?: ExecutionTier;
}

/** Agent is given projectRoot and passes it to runtime; no file access outside project without explicit permission. */
export class Agent {
  constructor(
    private readonly projectRoot: string,
    private readonly config: PhaseZeroConfig
  ) {}

  /**
   * Run with dynamic tier routing via ExecutionController.
   */
  async run(prompt: string, options?: AgentRunOptions): Promise<AgentRunResult> {
    const { createProviderFromPreset } = await import("../llm/registry.js");

    const llmProvider = this.config.llm
      ? createProviderFromPreset(this.config.llm.provider, {
          apiKey: this.config.llm.apiKey,
          baseUrl: this.config.llm.baseUrl,
          model: this.config.llm.model,
          timeoutMs: this.config.llm.timeoutMs,
        })
      : undefined;

    const forceTier: ExecutionTier | undefined =
      options?.forceAgentic ? 2 : options?.forceTier;

    // Load session history for conversation continuity (chat, CLI)
    let sessionHistory: import("./types.js").TranscriptMessage[] | undefined;
    if (options?.sessionId) {
      try {
        const entry = await loadSession(this.projectRoot, options.sessionId);
        sessionHistory = entry.messages;
      } catch {
        // Session load failure is non-fatal; continue without history
      }
    }

    const result = await runWithController(
      prompt,
      {
        projectRoot: this.projectRoot,
        config: this.config,
        llmProvider,
      },
      {
        sessionId: options?.sessionId,
        forceTier,
        sessionHistory,
      }
    );

    return {
      ok: result.ok,
      output: result.output,
      error: result.error,
      tier: result.tier,
    };
  }
}

/** Create an agent for the given project root and config. */
export function createAgent(projectRoot: string, config: PhaseZeroConfig): Agent {
  return new Agent(projectRoot, config);
}
