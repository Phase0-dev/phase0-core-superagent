/**
 * Lightweight conversational handler for simple prompts.
 * 
 * Skips:
 * - Tool decider
 * - Memory retrieval (or minimal conversational memory)
 * - Reflection
 * - Sub-agent recursion
 * - Multi-step loop
 * 
 * Just makes a direct LLM call and returns the response.
 */

import type { LLMProvider, ChatMessage } from "../llm/provider.js";
import type { PhaseZeroConfig } from "../config/schema.js";
import path from "node:path";
import fs from "node:fs/promises";

export interface ConversationalResult {
  ok: boolean;
  output?: string;
  error?: string;
}

/**
 * Run a lightweight conversational response.
 * For simple prompts like "hello", "thanks", etc.
 */
export async function runConversational(
  prompt: string,
  config: PhaseZeroConfig,
  llmProvider: LLMProvider | undefined,
  projectRoot: string,
  sessionId?: string
): Promise<ConversationalResult> {
  if (!llmProvider) {
    return {
      ok: false,
      error: "No LLM provider configured for conversational mode",
    };
  }

  try {
    // Optional: Load minimal conversational context from session
    let conversationHistory: ChatMessage[] = [];
    if (sessionId) {
      try {
        const sessionPath = path.join(projectRoot, ".phasezero", "sessions", `${sessionId}.json`);
        const sessionData = await fs.readFile(sessionPath, "utf-8");
        const session = JSON.parse(sessionData);
        
        // Only include recent conversational messages (last 3-5)
        const recentMessages = (session.messages || []).slice(-5);
        conversationHistory = recentMessages
          .filter((m: any) => m.role === "user" || m.role === "assistant")
          .map((m: any) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
          }));
      } catch {
        // Session doesn't exist or can't be read - that's fine
      }
    }

    // Build simple conversational prompt
    const messages: ChatMessage[] = [
      {
        role: "system",
        content: "You are a helpful AI assistant. Respond naturally and concisely to conversational prompts.",
      },
      ...conversationHistory,
      {
        role: "user",
        content: prompt,
      },
    ];

    // Single LLM call - no tool decider, no reflection, no loop
    const completion = await llmProvider.chat(messages);
    const response = completion.choices[0]?.message?.content || "";

    // Optionally save to session (lightweight)
    if (sessionId && response) {
      try {
        const sessionPath = path.join(projectRoot, ".phasezero", "sessions", `${sessionId}.json`);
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

        session.messages.push(
          { role: "user", content: prompt, timestamp: new Date().toISOString() },
          { role: "assistant", content: response, timestamp: new Date().toISOString() }
        );
        session.updatedAt = new Date().toISOString();
        
        // Keep only last 20 messages to avoid bloat
        if (session.messages.length > 20) {
          session.messages = session.messages.slice(-20);
        }

        await fs.writeFile(sessionPath, JSON.stringify(session, null, 2));
      } catch {
        // Session save failed - that's okay, continue
      }
    }

    return {
      ok: true,
      output: response,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
