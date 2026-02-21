/**
 * In-Loop Context Compaction — Phase 2.
 *
 * Production-grade context management for long-running agent loops.
 * Compacts loop context when usage crosses thresholds to prevent
 * context window overflow without losing critical information.
 *
 * Three strategies, applied in order:
 *   1. Tool result pruning: Collapse old tool outputs to one-line summaries
 *   2. Step collapsing: Merge old steps into a rolling summary
 *   3. LLM-driven summarization: Use the LLM to semantically compress the context
 *
 * The compaction module is invoked by the loop after every N steps (configurable)
 * and when the token accountant signals approaching budget limits.
 */

import type { LLMProvider, ChatMessage } from "../../llm/provider.js";
import type { StepLogEntry } from "../types.js";
import type { TokenAccountant } from "../monitoring/accountant.js";

// ─── Constants ───────────────────────────────────────────────────────────────

/** Chars per token approximation. */
const CHARS_PER_TOKEN = 4;

/** Compact every N steps in the loop (default). */
export const COMPACTION_INTERVAL_STEPS = 3;

/** Begin compaction when context fills this fraction of the window. */
export const COMPACTION_THRESHOLD = 0.65;

/** After compaction, aim to reduce context to this fraction. */
const COMPACTION_TARGET = 0.45;

/** Minimum steps in history before compaction is considered. */
const MIN_STEPS_FOR_COMPACTION = 2;

/** Keep the most recent N steps fully intact (never compact). */
const PROTECTED_RECENT_STEPS = 2;

/** Max chars for a single collapsed tool result summary. */
const COLLAPSED_RESULT_MAX_CHARS = 120;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CompactionResult {
    /** The compacted context string. */
    compactedContext: string;
    /** Chars before compaction. */
    originalChars: number;
    /** Chars after compaction. */
    compactedChars: number;
    /** Compression ratio (0-1, lower is more compressed). */
    ratio: number;
    /** Strategy used for compaction. */
    strategy: "tool_prune" | "step_collapse" | "llm_summarize" | "none";
    /** Summary of the compacted content (for observability). */
    summary?: string;
}

export interface CompactionOptions {
    /** Current loop context string. */
    context: string;
    /** Context window size in tokens. */
    contextWindowTokens: number;
    /** Steps completed so far. */
    steps: StepLogEntry[];
    /** Current step index (0-based). */
    currentStepIndex: number;
    /** LLM provider for semantic summarization (optional — degrades gracefully). */
    llmProvider?: LLMProvider;
    /** Token accountant for budget-aware decisions. */
    tokenAccountant?: TokenAccountant;
    /** Original user prompt (preserved through compaction). */
    originalPrompt?: string;
}

// ─── Core Compaction ─────────────────────────────────────────────────────────

/**
 * Determine if compaction is needed based on context size and step count.
 */
export function shouldCompact(
    contextChars: number,
    contextWindowTokens: number,
    currentStepIndex: number,
    intervalSteps: number = COMPACTION_INTERVAL_STEPS,
): boolean {
    // Check step interval
    if (currentStepIndex < MIN_STEPS_FOR_COMPACTION) return false;
    if ((currentStepIndex + 1) % intervalSteps !== 0) return false;

    // Check context usage
    const maxChars = contextWindowTokens * CHARS_PER_TOKEN;
    const usage = contextChars / maxChars;
    return usage >= COMPACTION_THRESHOLD;
}

/**
 * Compact the loop context to fit within budget.
 *
 * Strategy selection:
 *   1. If context has structured tool results → prune old results
 *   2. If context has step blocks → collapse old steps into summary
 *   3. If still too large and LLM available → semantic summarization
 *   4. Fallback → head/tail truncation with note
 */
export async function compactLoopContext(
    options: CompactionOptions,
): Promise<CompactionResult> {
    const {
        context,
        contextWindowTokens,
        steps,
        currentStepIndex,
        llmProvider,
        tokenAccountant,
        originalPrompt,
    } = options;

    const originalChars = context.length;
    const maxChars = Math.floor(contextWindowTokens * CHARS_PER_TOKEN * COMPACTION_TARGET);

    // Nothing to do if already under target
    if (originalChars <= maxChars) {
        return {
            compactedContext: context,
            originalChars,
            compactedChars: originalChars,
            ratio: 1,
            strategy: "none",
        };
    }

    // ── Strategy 1: Tool Result Pruning ────────────────────────────────────

    let compacted = pruneToolResults(context, currentStepIndex);
    if (compacted.length <= maxChars) {
        return {
            compactedContext: compacted,
            originalChars,
            compactedChars: compacted.length,
            ratio: compacted.length / originalChars,
            strategy: "tool_prune",
        };
    }

    // ── Strategy 2: Step Collapsing ────────────────────────────────────────

    compacted = collapseOldSteps(compacted, currentStepIndex);
    if (compacted.length <= maxChars) {
        return {
            compactedContext: compacted,
            originalChars,
            compactedChars: compacted.length,
            ratio: compacted.length / originalChars,
            strategy: "step_collapse",
        };
    }

    // ── Strategy 3: LLM-Driven Summarization ──────────────────────────────

    if (llmProvider) {
        try {
            const canAffordSummarization = !tokenAccountant || tokenAccountant.canAfford(500);
            if (canAffordSummarization) {
                const summarized = await llmSummarize(
                    compacted,
                    maxChars,
                    llmProvider,
                    originalPrompt,
                );
                if (summarized) {
                    // Record summarization token cost
                    if (tokenAccountant) {
                        tokenAccountant.record("context_assembly", 500, "compaction-summarize");
                    }
                    return {
                        compactedContext: summarized.text,
                        originalChars,
                        compactedChars: summarized.text.length,
                        ratio: summarized.text.length / originalChars,
                        strategy: "llm_summarize",
                        summary: summarized.summary,
                    };
                }
            }
        } catch {
            // LLM summarization failed — fall through to truncation
        }
    }

    // ── Fallback: Head/Tail Truncation ─────────────────────────────────────

    compacted = headTailTruncate(compacted, maxChars);
    return {
        compactedContext: compacted,
        originalChars,
        compactedChars: compacted.length,
        ratio: compacted.length / originalChars,
        strategy: "step_collapse", // Treated as a degraded collapse
    };
}

// ─── Strategy Implementations ────────────────────────────────────────────────

/**
 * Strategy 1: Prune old tool results to one-line summaries.
 * Preserves recent step results fully.
 */
function pruneToolResults(context: string, currentStepIndex: number): string {
    // Match "# Step N Results" blocks
    const stepRegex = /\n\n# Step (\d+) Results\n([\s\S]*?)(?=\n\n# Step|\n\n# Reflection|$)/g;
    const matches = [...context.matchAll(stepRegex)];

    if (matches.length <= PROTECTED_RECENT_STEPS) return context;

    let result = context;

    // Prune all but the most recent PROTECTED_RECENT_STEPS
    const toPrune = matches.slice(0, matches.length - PROTECTED_RECENT_STEPS);

    for (const match of toPrune) {
        const stepNum = match[1];
        const fullBlock = match[0];
        const resultContent = match[2];

        // Create a one-line summary of each tool result
        const toolResultLines = resultContent.split("\n").filter(l => l.trim());
        const summaries = toolResultLines.map(line => {
            // Extract tool ID from "[toolId] content"
            const toolMatch = line.match(/^\[([^\]]+)\]/);
            if (toolMatch) {
                const toolId = toolMatch[1];
                const content = line.slice(toolMatch[0].length).trim();
                if (content.startsWith("Error:")) {
                    return `[${toolId}] Error (see details above)`;
                }
                return `[${toolId}] ${content.slice(0, COLLAPSED_RESULT_MAX_CHARS)}${content.length > COLLAPSED_RESULT_MAX_CHARS ? "…" : ""}`;
            }
            return line.slice(0, COLLAPSED_RESULT_MAX_CHARS);
        });

        const collapsed = `\n\n# Step ${stepNum} Results [COMPACTED]\n${summaries.join("\n")}`;
        result = result.replace(fullBlock, collapsed);
    }

    return result;
}

/**
 * Strategy 2: Collapse old steps into a rolling summary paragraph.
 * Keeps the most recent PROTECTED_RECENT_STEPS steps fully intact.
 */
function collapseOldSteps(context: string, currentStepIndex: number): string {
    const stepRegex = /\n\n# Step (\d+) Results[^\n]*\n([\s\S]*?)(?=\n\n# Step|\n\n# Reflection|$)/g;
    const matches = [...context.matchAll(stepRegex)];

    if (matches.length <= PROTECTED_RECENT_STEPS) return context;

    const toPrune = matches.slice(0, matches.length - PROTECTED_RECENT_STEPS);

    // Build a rolling summary from old steps
    const summaryLines: string[] = [];
    for (const match of toPrune) {
        const stepNum = match[1];
        const content = match[2];
        // Extract tool IDs called in this step
        const toolIds = [...content.matchAll(/\[([^\]]+)\]/g)].map(m => m[1]);
        const uniqueTools = [...new Set(toolIds)];
        const hasErrors = content.includes("Error:");
        summaryLines.push(
            `Step ${stepNum}: ${uniqueTools.join(", ")}${hasErrors ? " (had errors)" : " (ok)"}`,
        );
    }

    // Replace all old step blocks with a single summary block
    let result = context;
    for (const match of toPrune) {
        result = result.replace(match[0], "");
    }

    const summaryBlock = `\n\n# Previous Steps Summary (compacted)\n${summaryLines.join("\n")}\n`;

    // Insert summary before the first remaining step
    const firstRemainingStep = /\n\n# Step \d+ Results/;
    const insertPoint = result.search(firstRemainingStep);
    if (insertPoint >= 0) {
        result = result.slice(0, insertPoint) + summaryBlock + result.slice(insertPoint);
    } else {
        result += summaryBlock;
    }

    return result;
}

/**
 * Strategy 3: LLM-driven semantic summarization.
 * Uses a compact system prompt to ask the LLM to summarize the context
 * while preserving critical information for the ongoing task.
 */
async function llmSummarize(
    context: string,
    maxChars: number,
    llmProvider: LLMProvider,
    originalPrompt?: string,
): Promise<{ text: string; summary: string } | null> {
    const messages: ChatMessage[] = [
        {
            role: "system",
            content: [
                "You are a context compressor for an AI coding agent.",
                "Summarize the following agent execution context into a shorter version.",
                "PRESERVE: The original task, key findings, file paths mentioned, errors encountered, current strategy.",
                "REMOVE: Redundant tool outputs, verbose intermediate reasoning, repeated information.",
                `TARGET: Reduce to approximately ${Math.floor(maxChars / CHARS_PER_TOKEN)} tokens.`,
                originalPrompt ? `\nOriginal user task: ${originalPrompt.slice(0, 500)}` : "",
            ].filter(Boolean).join("\n"),
        },
        {
            role: "user",
            content: `Compress this execution context:\n\n${context.slice(0, maxChars * 2)}`,
        },
    ];

    const response = await llmProvider.chat(messages);
    const text = response.choices?.[0]?.message?.content;
    if (!text || text.length < 50) return null;

    return {
        text: `# Compacted Context (LLM-summarized)\n${text}`,
        summary: text.slice(0, 200),
    };
}

/**
 * Fallback: Head/tail truncation with compression note.
 */
function headTailTruncate(context: string, maxChars: number): string {
    const headChars = Math.floor(maxChars * 0.35);
    const tailChars = Math.floor(maxChars * 0.55);
    const note = "\n\n[… CONTEXT COMPACTED — old steps collapsed to fit budget …]\n\n";
    return context.slice(0, headChars) + note + context.slice(-tailChars);
}

// ─── Tool Result Compaction ──────────────────────────────────────────────────

/**
 * Compact a single tool result string.
 * Used by the loop to truncate individual tool outputs before they enter context.
 */
export function compactToolResult(
    output: string,
    maxChars: number,
    toolId?: string,
): string {
    if (output.length <= maxChars) return output;

    // For structured output (JSON), try to keep the structure
    if (output.startsWith("{") || output.startsWith("[")) {
        try {
            const parsed = JSON.parse(output);
            const compact = JSON.stringify(parsed, null, 0);
            if (compact.length <= maxChars) return compact;
        } catch {
            // Not valid JSON, fall through
        }
    }

    // Head truncation with note
    const keepChars = Math.max(200, maxChars - 100);
    const lastNewline = output.lastIndexOf("\n", keepChars);
    const cutPoint = lastNewline > keepChars * 0.7 ? lastNewline : keepChars;
    return (
        output.slice(0, cutPoint) +
        `\n\n[${toolId ?? "Tool"} output truncated: ${output.length} chars → ${cutPoint} chars. Request specific sections if needed.]`
    );
}

// ─── Context Usage Estimation ────────────────────────────────────────────────

/**
 * Estimate current context usage as a fraction of the context window.
 */
export function estimateContextUsage(
    contextChars: number,
    contextWindowTokens: number,
): { tokens: number; fraction: number; overBudget: boolean } {
    const tokens = Math.ceil(contextChars / CHARS_PER_TOKEN);
    const fraction = tokens / contextWindowTokens;
    return {
        tokens,
        fraction,
        overBudget: fraction > 1.0,
    };
}
