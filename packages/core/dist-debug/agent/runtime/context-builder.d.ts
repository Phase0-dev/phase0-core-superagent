import type { ContextChunk } from "./types.js";
/** Rough token estimate: ~4 chars per token for English. */
export declare function estimateTokens(text: string): number;
export interface BuildContextOptions {
    projectRoot: string;
    activeTask: string;
    maxContextTokens: number;
    maxLogEntries?: number;
    maxLogChars?: number;
    /** Per-file bootstrap char limit (default from config or 20_000). */
    bootstrapMaxChars?: number;
    /** Total bootstrap + injected context char budget (default 150_000). */
    bootstrapTotalMaxChars?: number;
    /** Session history: last N turns for context. */
    sessionId?: string;
    sessionHistoryTurns?: number;
    /** Selective memory: query used for retrieval. */
    memoryQuery?: string;
    maxRetrievedMemoryChars?: number;
}
/**
 * Build ordered context chunks with per-file and total budget. SOUL never trimmed;
 * other files truncated with head+tail when over bootstrapMaxChars; total cap bootstrapTotalMaxChars.
 */
export declare function buildContextChunks(options: BuildContextOptions): Promise<ContextChunk[]>;
/**
 * Assemble final context string under maxContextTokens.
 * SOUL never trimmed; lower-priority chunks trimmed when over limit.
 */
export declare function assembleContext(chunks: ContextChunk[], maxContextTokens: number): string;
export declare function buildContext(options: BuildContextOptions): Promise<string>;
