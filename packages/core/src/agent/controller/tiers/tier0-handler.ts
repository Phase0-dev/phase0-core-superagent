/**
 * Tier 0 Handler: Direct conversational response.
 *
 * Zero tools, zero loop, minimal context.
 * Fast path for greetings, acknowledgments, and simple questions.
 *
 * OpenClaw-aligned: loads SOUL.md persona + recent session for continuity,
 * but never launches tools or reflection. Single LLM call.
 */

import type { PhaseZeroConfig } from "../../../config/schema.js";
import type { LLMProvider, ChatMessage } from "../../../llm/provider.js";
import type { TranscriptMessage } from "../../types.js";
import type { RuntimeContext } from "../../execution/orchestrator.js";
import { logInteraction } from "../../monitoring/logger.js";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";

export interface Tier0Options {
  projectRoot: string;
  config: PhaseZeroConfig;
  llmProvider?: LLMProvider;
  sessionId?: string;
  sessionHistory?: TranscriptMessage[];
  /** RuntimeContext for subsystem integration (token accounting). */
  runtimeContext?: RuntimeContext;
}

export interface Tier0Result {
  ok: boolean;
  output?: string;
  error?: string;
  tokensUsed?: number;
}

/**
 * Load lightweight persona from SOUL.md (first 500 chars) if available.
 */
async function loadPersonaHint(projectRoot: string): Promise<string> {
  const locations = [
    path.join(projectRoot, ".phasezero", "SOUL.md"),
    path.join(projectRoot, "SOUL.md"),
  ];
  for (const loc of locations) {
    try {
      const raw = await fs.readFile(loc, "utf-8");
      if (raw.trim()) {
        // Only first 500 chars for persona context
        return raw.trim().slice(0, 500);
      }
    } catch {
      // Not found
    }
  }
  return "";
}

export async function handleTier0(
  prompt: string,
  options: Tier0Options,
): Promise<Tier0Result> {
  const { config, sessionId, sessionHistory = [], runtimeContext: ctx } = options;

  // Resolve LLM provider: RuntimeContext > explicit > none
  const llmProvider = ctx?.llmProvider ?? options.llmProvider;
  if (!llmProvider) {
    return {
      ok: false,
      error: "No LLM provider configured for Tier 0",
    };
  }

  try {
    // 1. Build lightweight system prompt
    const persona = await loadPersonaHint(options.projectRoot);
    const systemContent = [
      "You are PhaseZero, a helpful AI assistant.",
      persona ? `\nPersona context:\n${persona}` : "",
      "\nRespond naturally and concisely. Keep responses brief for simple prompts.",
      "\nDo not mention tools, files, or internal systems unless asked.",
    ]
      .filter(Boolean)
      .join("\n");

    // 2. Include recent conversation (last 5 messages) for continuity
    const recentHistory: ChatMessage[] = sessionHistory
      .slice(-5)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    // 3. Build messages
    const messages: ChatMessage[] = [
      { role: "system", content: systemContent },
      ...recentHistory,
      { role: "user", content: prompt },
    ];

    // 4. Single LLM call
    const completion = await llmProvider.chat(messages);
    const response = completion.choices?.[0]?.message?.content || "";
    const tokensUsed =
      completion.usage?.total_tokens ??
      completion.usage?.prompt_tokens ??
      undefined;

    // Record token usage in RuntimeContext accountant
    if (ctx?.tokenAccountant && tokensUsed) {
      ctx.tokenAccountant.record("prompt", tokensUsed, "tier0-response");
    }

    // 5. Persist to session (lightweight)
    if (sessionId && response) {
      await persistToSession(options.projectRoot, sessionId, prompt, response);
    }

    // 6. Log interaction
    try {
      const runId = `tier0-${Date.now()}-${randomUUID().slice(0, 8)}`;
      await logInteraction(options.projectRoot, {
        timestamp: new Date().toISOString(),
        sessionId,
        runId,
        userInput: prompt,
        finalOutput: response,
        metadata: {
          tier: 0,
          tokensUsed,
        },
        messages: sessionHistory,
      });
    } catch {
      // Logging failure is non-fatal
    }

    return {
      ok: true,
      output: response,
      tokensUsed,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    // Log error interaction
    try {
      const runId = `tier0-error-${Date.now()}-${randomUUID().slice(0, 8)}`;
      await logInteraction(options.projectRoot, {
        timestamp: new Date().toISOString(),
        sessionId: options.sessionId,
        runId,
        userInput: prompt,
        error: errorMsg,
        metadata: {
          tier: 0,
        },
        messages: sessionHistory,
      });
    } catch {
      // Logging failure is non-fatal
    }
    return {
      ok: false,
      error: errorMsg,
    };
  }
}

/**
 * Persist the exchange to session file (lightweight swap).
 */
async function persistToSession(
  projectRoot: string,
  sessionId: string,
  prompt: string,
  response: string,
): Promise<void> {
  try {
    const sessionPath = path.join(
      projectRoot,
      ".phasezero",
      "sessions",
      `${sessionId}.json`,
    );
    const sessionDir = path.dirname(sessionPath);
    await fs.mkdir(sessionDir, { recursive: true });

    let session: any;
    try {
      const existing = await fs.readFile(sessionPath, "utf-8");
      session = JSON.parse(existing);
    } catch {
      session = {
        sessionId,
        messages: [],
        updatedAt: new Date().toISOString(),
      };
    }

    const now = new Date().toISOString();
    session.messages.push(
      { role: "user", content: prompt, timestamp: now },
      { role: "assistant", content: response, timestamp: now },
    );
    session.updatedAt = now;

    // Cap at 30 messages
    if (session.messages.length > 30) {
      session.messages = session.messages.slice(-30);
    }

    await fs.writeFile(sessionPath, JSON.stringify(session, null, 2));
  } catch {
    // Non-fatal: session persistence failure
  }
}
