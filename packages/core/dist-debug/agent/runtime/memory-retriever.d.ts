export interface RetrievedMemory {
    content: string;
    type: "long-term" | "short-term";
    createdAt: string;
    score?: number;
}
export interface RetrieveOptions {
    projectRoot: string;
    query: string;
    maxLongTerm?: number;
    maxShortTerm?: number;
    minScore?: number;
    /** Dedupe by content fingerprint to avoid near-duplicate snippets. */
    dedupe?: boolean;
}
/**
 * Retrieve memories relevant to the query. If query is empty, returns by recency only.
 */
export declare function retrieveMemories(options: RetrieveOptions): Promise<RetrievedMemory[]>;
/** Format retrieved memories for context; cap each memory content to avoid one huge entry. */
export declare function formatRetrievedForContext(memories: RetrievedMemory[], maxChars: number): string;
