/**
 * Semantic Tool Search — Phase 5.
 *
 * When the agent has many tools (>20), injecting ALL tool definitions
 * into the context is wasteful. This module uses lightweight semantic
 * similarity to select only the most relevant tools for a given prompt.
 *
 * Approach:
 *   1. At startup, compute a simple TF-IDF-like fingerprint for each tool
 *      description (no external embeddings needed — works offline).
 *   2. Given a user prompt, compute its fingerprint and rank all tools
 *      by cosine similarity.
 *   3. Return the top-K most relevant tools.
 *
 * Threshold: if there are fewer than TOOL_COUNT_THRESHOLD tools, skip
 * semantic search and return all tools (the overhead isn't worth it).
 */

import type { SkillDescriptor } from "../../skills/registry/types.js";

// ─── Configuration ───────────────────────────────────────────────────────────

/** Below this count, inject all tools (no search needed). */
export const TOOL_COUNT_THRESHOLD = 20;

/** Default number of top tools to select. */
export const DEFAULT_TOP_K = 12;

/** Stop words to exclude from fingerprinting. */
const STOP_WORDS = new Set([
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "have", "has", "had", "do", "does", "did", "will", "would", "could",
    "should", "may", "might", "shall", "can", "to", "of", "in", "for",
    "on", "with", "at", "by", "from", "as", "into", "through", "during",
    "before", "after", "above", "below", "between", "and", "but", "or",
    "not", "no", "if", "then", "else", "when", "where", "how", "what",
    "which", "who", "that", "this", "it", "its",
]);

// ─── Text Fingerprinting (TF-IDF-like) ──────────────────────────────────────

/** Tokenize text into normalized terms. */
function tokenize(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9_\- ]/g, " ")
        .split(/\s+/)
        .filter(t => t.length > 1 && !STOP_WORDS.has(t));
}

/** Compute term frequency vector for a text. */
function termFrequency(tokens: string[]): Map<string, number> {
    const tf = new Map<string, number>();
    for (const token of tokens) {
        tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    // Normalize by total count
    const total = tokens.length || 1;
    for (const [k, v] of tf) {
        tf.set(k, v / total);
    }
    return tf;
}

/** Compute cosine similarity between two term frequency vectors. */
function cosineSimilarity(
    a: Map<string, number>,
    b: Map<string, number>,
): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (const [term, freqA] of a) {
        dotProduct += freqA * (b.get(term) ?? 0);
        normA += freqA * freqA;
    }
    for (const [, freqB] of b) {
        normB += freqB * freqB;
    }

    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dotProduct / denom;
}

// ─── Tool Index ──────────────────────────────────────────────────────────────

export interface ToolIndexEntry {
    skill: SkillDescriptor;
    /** Combined text used for fingerprinting. */
    searchText: string;
    /** Pre-computed term frequency vector. */
    tf: Map<string, number>;
}

/**
 * Build a searchable index from tool descriptors.
 * Each tool's searchable text = id + name + description + tags + schema keys.
 */
export function buildToolIndex(
    skills: Map<string, SkillDescriptor> | SkillDescriptor[],
): ToolIndexEntry[] {
    const entries: ToolIndexEntry[] = [];
    const items = skills instanceof Map ? Array.from(skills.values()) : skills;

    for (const skill of items) {
        const parts: string[] = [
            skill.id,
            skill.name || "",
            skill.description || "",
            skill.group ?? "",
        ];

        // Include schema property names as searchable terms
        if (skill.schema?.properties) {
            parts.push(...Object.keys(skill.schema.properties));
        }

        const searchText = parts.join(" ");
        const tokens = tokenize(searchText);
        const tf = termFrequency(tokens);

        entries.push({ skill, searchText, tf });
    }

    return entries;
}

// ─── Search ──────────────────────────────────────────────────────────────────

export interface ToolSearchResult {
    skill: SkillDescriptor;
    score: number;
}

/**
 * Search for the most relevant tools given a user prompt.
 *
 * Returns top-K tools sorted by relevance score (highest first).
 * If tool count is below TOOL_COUNT_THRESHOLD, returns all tools.
 */
export function searchRelevantTools(
    query: string,
    index: ToolIndexEntry[],
    topK: number = DEFAULT_TOP_K,
): ToolSearchResult[] {
    // Below threshold: return all tools
    if (index.length <= TOOL_COUNT_THRESHOLD) {
        return index.map(e => ({ skill: e.skill, score: 1.0 }));
    }

    // Compute query fingerprint
    const queryTokens = tokenize(query);
    const queryTf = termFrequency(queryTokens);

    // Score all tools
    const scored: ToolSearchResult[] = index.map(entry => ({
        skill: entry.skill,
        score: cosineSimilarity(queryTf, entry.tf),
    }));

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);

    // Return top-K, but always include tools with score > 0
    const topResults = scored.slice(0, topK);

    // Also include any tools with very high scores that didn't make the cut
    for (let i = topK; i < scored.length; i++) {
        if (scored[i].score > 0.5) {
            topResults.push(scored[i]);
        } else {
            break; // Already sorted, so remaining are lower
        }
    }

    return topResults;
}

// ─── Tool Definition Formatting ──────────────────────────────────────────────

/**
 * Format tool definitions for context injection.
 * Produces a concise reference that the LLM uses to understand available tools.
 */
export function formatToolDefinitions(tools: SkillDescriptor[]): string {
    if (tools.length === 0) return "";

    const lines: string[] = ["# Available Tools\n"];

    for (const tool of tools) {
        lines.push(`## ${tool.id}`);
        if (tool.name && tool.name !== tool.id) {
            lines.push(`**${tool.name}**`);
        }
        if (tool.description) {
            lines.push(tool.description);
        }
        if (tool.schema?.properties) {
            const params = Object.entries(tool.schema.properties)
                .map(([k, v]) => {
                    const desc = (v as any)?.description || "";
                    const type = (v as any)?.type || "any";
                    const required = tool.schema?.required?.includes(k) ? " (required)" : "";
                    return `  - \`${k}\` (${type})${required}: ${desc}`;
                })
                .join("\n");
            if (params) lines.push(`Parameters:\n${params}`);
        }
        if (tool.riskLevel) {
            lines.push(`Risk: ${tool.riskLevel}`);
        }
        lines.push(""); // blank line separator
    }

    return lines.join("\n");
}

/**
 * Get relevant tool definitions for a given prompt.
 * This is the main entry point for context builders.
 *
 * @returns Formatted tool definitions string and the count of selected tools.
 */
export function getRelevantToolDefinitions(
    query: string,
    skills: Map<string, SkillDescriptor>,
    topK: number = DEFAULT_TOP_K,
): { content: string; selectedCount: number; totalCount: number } {
    const totalCount = skills.size;
    const index = buildToolIndex(skills);
    const results = searchRelevantTools(query, index, topK);
    const selectedTools = results.map(r => r.skill);
    const content = formatToolDefinitions(selectedTools);

    return {
        content,
        selectedCount: selectedTools.length,
        totalCount,
    };
}
