/**
 * Context Assembler — Extracted from builder.ts
 *
 * Assembles context chunks into a single string, respecting token
 * budgets and per-source caps. Higher-priority chunks are included
 * first; lower-priority chunks are progressively trimmed or dropped.
 *
 * Separation rationale: Assembly is a distinct algorithmic concern
 * from chunk building. It implements the budget-aware prioritization
 * logic that determines what fits in the context window. This is
 * independently testable with known inputs and expected outputs.
 */

import type { ContextChunk } from "../types.js";
import { CHARS_PER_TOKEN, estimateTokens, truncateHeadTail } from "./tokens.js";

/**
 * Per-source budget caps: max share of context window per category.
 * Prevents any single source from monopolizing the context.
 * Sum intentionally exceeds 1.0 — not all sources are present in every build.
 */
export const SOURCE_BUDGET_CAPS: Record<string, number> = {
    SOUL: 0.10,              // Global identity config
    USER: 0.08,              // Project config
    AGENTS: 0.05,            // Agent definitions
    MEMORY: 0.22,            // Long-term + short-term memory
    RETRIEVED: 0.18,         // Codebase retrieval
    TOOLS: 0.07,             // Tool definitions
    WORKING_SET: 0.02,       // Active files list
    SESSION: 0.25,           // Session history
    COMPACTION_SUMMARY: 0.08, // Compaction summary
    TASK: 0.10,              // User prompt
    LOG: 0.05,               // Recent activity logs
    IDENTITY: 0.05,          // Sub-agent identity
};

/**
 * Assemble context chunks into a single string, respecting token budget.
 * Higher-priority chunks are included first; lower-priority chunks are
 * progressively trimmed or dropped to fit.
 * Per-source caps prevent any category from monopolizing the window.
 */
export function assembleContext(chunks: ContextChunk[], maxContextTokens: number): string {
    // Sort by priority descending
    const sorted = [...chunks].sort((a, b) => b.priority - a.priority);

    // Track per-source consumption
    const sourceTokensUsed: Record<string, number> = {};
    let totalTokens = 0;
    const included: string[] = [];

    for (const chunk of sorted) {
        // Per-source budget cap
        const sourceKey = chunk.source;
        const maxSourceTokens = Math.floor(maxContextTokens * (SOURCE_BUDGET_CAPS[sourceKey] ?? 0.10));
        const sourceUsed = sourceTokensUsed[sourceKey] ?? 0;
        const sourceRemaining = maxSourceTokens - sourceUsed;

        if (sourceRemaining <= 0) continue; // This source already hit its cap

        // Global budget check
        const globalRemaining = maxContextTokens - totalTokens;
        if (globalRemaining <= 0) break;

        // Effective available tokens: min of source cap remaining and global remaining
        const effectiveRemaining = Math.min(sourceRemaining, globalRemaining);

        if (chunk.estimatedTokens <= effectiveRemaining) {
            // Chunk fits entirely
            included.push(chunk.content);
            totalTokens += chunk.estimatedTokens;
            sourceTokensUsed[sourceKey] = sourceUsed + chunk.estimatedTokens;
        } else if (effectiveRemaining > 100) {
            // Truncate to fit within budget
            const maxChars = effectiveRemaining * CHARS_PER_TOKEN;
            const truncated = truncateHeadTail(chunk.content, maxChars);
            const truncTokens = estimateTokens(truncated);
            included.push(truncated);
            totalTokens += truncTokens;
            sourceTokensUsed[sourceKey] = sourceUsed + truncTokens;
        }
        // else: not enough room, skip
    }

    return included.join("\n\n---\n\n");
}
