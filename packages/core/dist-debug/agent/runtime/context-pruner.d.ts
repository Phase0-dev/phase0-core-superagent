/**
 * Context pruning: trim session history and tool results to stay within budget.
 * Open Claw-style: keep head + tail of long tool results; cap turns.
 */
import type { TranscriptMessage } from "./types.js";
export interface PruneSessionOptions {
    messages: TranscriptMessage[];
    maxTurns: number;
    maxChars: number;
    /** Soft-trim tool result content to this many chars (head + tail). */
    softTrimToolResultChars?: number;
}
/**
 * Prune session to last N turns and optionally trim long tool result content (head+tail).
 */
export declare function pruneSessionForContext(options: PruneSessionOptions): TranscriptMessage[];
export declare function estimateContextChars(messages: TranscriptMessage[]): number;
