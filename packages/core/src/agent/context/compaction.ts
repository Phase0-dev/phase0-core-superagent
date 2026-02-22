/**
 * Context Compaction — Extracted from builder.ts
 *
 * Handles context window overflow by summarizing older messages
 * to free up space for new content. Supports LLM-based summarization
 * with a heuristic fallback.
 *
 * Separation rationale: Compaction is an independent concern from
 * context building. It can be triggered by different callers
 * (execution loop, manual compaction, auto-summarization) and
 * should be testable independently.
 */

import type { TranscriptMessage } from "../types.js";
import type { LLMProvider } from "../../llm/provider.js";
import { estimateTokens } from "./tokens.js";

/**
 * Check if context needs compaction (history oversized relative to window).
 * Returns true if session history alone would consume >50% of context budget.
 */
export function needsCompaction(
    sessionHistory: TranscriptMessage[],
    maxContextTokens: number,
    maxHistoryShare = 0.5,
): boolean {
    const historyTokens = sessionHistory.reduce(
        (sum, m) => sum + estimateTokens(m.content),
        0,
    );
    return historyTokens > maxContextTokens * maxHistoryShare;
}

/**
 * Compaction: summarize old messages to free context window.
 * Uses the first 40% of messages as the compaction target.
 * Falls back to simple truncation if LLM is unavailable.
 */
export async function compactSessionHistory(
    messages: TranscriptMessage[],
    maxContextTokens: number,
    llmProvider?: LLMProvider,
): Promise<{ summary: string; retained: TranscriptMessage[] }> {
    if (messages.length <= 4) {
        // Too few messages to compact
        return { summary: "", retained: messages };
    }

    // Split: compact the first ~40% of messages
    const splitPoint = Math.max(2, Math.floor(messages.length * 0.4));
    const toCompact = messages.slice(0, splitPoint);
    const toRetain = messages.slice(splitPoint);

    // Generate summary
    const compactText = toCompact
        .map((m) => `[${m.role}] ${m.content.slice(0, 500)}`)
        .join("\n");

    if (llmProvider) {
        try {
            const summaryCompletion = await llmProvider.chat([
                {
                    role: "system",
                    content:
                        "Summarize the following conversation history concisely. Preserve: decisions made, files modified, errors encountered, TODOs, open questions, and key constraints. Output only the summary.",
                },
                { role: "user", content: compactText },
            ]);
            const summary = summaryCompletion.choices[0]?.message?.content || "";
            if (summary.trim()) {
                return { summary: summary.trim(), retained: toRetain };
            }
        } catch {
            // LLM summary failed, fall through to heuristic
        }
    }

    // Heuristic fallback: extract key lines
    const keyLines: string[] = [];
    for (const m of toCompact) {
        if (m.role === "user") {
            keyLines.push(`User asked: ${m.content.slice(0, 100)}`);
        } else if (m.role === "assistant" && m.content.length > 50) {
            keyLines.push(`Agent responded: ${m.content.slice(0, 100)}`);
        }
    }
    const fallbackSummary =
        `Prior conversation (${toCompact.length} messages compacted):\n` +
        keyLines.slice(0, 10).join("\n");

    return { summary: fallbackSummary, retained: toRetain };
}
