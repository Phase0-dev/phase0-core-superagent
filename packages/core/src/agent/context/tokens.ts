/**
 * Token Estimation & Content Truncation — Extracted from builder.ts
 *
 * Pure utility functions for estimating token counts from text and
 * truncating content to fit within context budgets.
 *
 * Separation rationale: These are stateless, reusable utilities needed
 * by the context builder, assembler, compaction, and any module that
 * works with context budgets. Extracting them eliminates duplication
 * and enables independent testing.
 */

import fs from "node:fs/promises";

export const CHARS_PER_TOKEN = 4;

/**
 * Estimate number of tokens from character count.
 * Uses a simple 4-chars-per-token heuristic.
 */
export function estimateTokens(text: string): number {
    return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/**
 * Truncate long content with head + tail strategy.
 * Preserves the beginning (70%) and end (30%) of content,
 * inserting a trim indicator in the middle.
 *
 * Ported from Crush's context window management pattern.
 */
export function truncateHeadTail(content: string, maxChars: number): string {
    if (content.length <= maxChars) return content;
    const headRatio = 0.7;
    const tailRatio = 0.3;
    const head = Math.floor(maxChars * headRatio);
    const tail = Math.floor(maxChars * tailRatio);
    return (
        content.slice(0, head) +
        "\n\n[... content trimmed to fit context budget ...]\n\n" +
        content.slice(-tail)
    );
}

/**
 * Read a file if it exists, return null otherwise.
 * Silently handles ENOENT and returns trimmed content.
 */
export async function readFileOrNull(filePath: string): Promise<string | null> {
    try {
        const content = await fs.readFile(filePath, "utf-8");
        return content.trim() || null;
    } catch {
        return null;
    }
}
