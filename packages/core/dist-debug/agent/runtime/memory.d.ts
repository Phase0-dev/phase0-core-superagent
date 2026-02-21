export interface MemoryEntry {
    id: string;
    content: string;
    type: "decision" | "fact" | "preference" | "event";
    createdAt: string;
    tags?: string[];
}
export interface LongTermMemory {
    version: number;
    entries: MemoryEntry[];
    updatedAt: string;
}
export interface ShortTermMemory {
    version: number;
    entries: Array<{
        content: string;
        createdAt: string;
    }>;
    updatedAt: string;
}
export declare function ensureMemoryDir(projectRoot: string): Promise<void>;
/** Append a decision or fact to long-term memory (atomic; cap at MAX_LONG_TERM_ENTRIES). */
export declare function writeLongTerm(projectRoot: string, entry: Omit<MemoryEntry, "id" | "createdAt">): Promise<void>;
/** Append to short-term memory (atomic; cap at MAX_SHORT_TERM_ENTRIES). */
export declare function writeShortTerm(projectRoot: string, content: string): Promise<void>;
/** Read long-term memory for context. */
export declare function getLongTerm(projectRoot: string): Promise<MemoryEntry[]>;
/** Read short-term memory for context. */
export declare function getShortTerm(projectRoot: string): Promise<ShortTermMemory["entries"]>;
/** Format long-term entries for context string. */
export declare function formatLongTermForContext(entries: MemoryEntry[], maxChars: number): string;
/** Format short-term entries for context. */
export declare function formatShortTermForContext(entries: ShortTermMemory["entries"], maxChars: number): string;
/**
 * Compress short-term into long-term atomically.
 * OpenClaw-level features:
 *   - Structured JSON compression with entity/path extraction
 *   - Active-task protection: entries after protectAfter timestamp are not compressed
 *   - Hallucination guard in LLM prompt
 *   - Atomic writes with crash safety
 */
export declare function compressShortToLong(projectRoot: string, options?: {
    maxToCompress?: number;
    llmProvider?: import("../../llm/provider.js").LLMProvider;
    /** ISO timestamp: entries created after this time are protected from compression (active task). */
    protectAfter?: string;
}): Promise<number>;
/** Initialize memory files with empty state (e.g. after bootstrap). */
export declare function initializeMemory(projectRoot: string): Promise<void>;
