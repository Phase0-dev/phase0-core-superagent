import type { InteractionLogEntry } from "./types.js";
export declare function resolveLogsDir(projectRoot: string): string;
/** Append one interaction to the daily log file. Sanitizes entry to avoid huge/circular payloads. */
export declare function logInteraction(projectRoot: string, entry: InteractionLogEntry): Promise<void>;
/** Read recent log entries from daily files (newest first). Handles malformed filenames/dates. */
export declare function readRecentLogs(projectRoot: string, options?: {
    maxEntries?: number;
    maxDays?: number;
}): Promise<InteractionLogEntry[]>;
/** Format recent logs into a single context string for the context builder. */
export declare function formatLogsForContext(entries: InteractionLogEntry[], maxChars: number): string;
