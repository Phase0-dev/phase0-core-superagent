import type { TranscriptMessage } from "./types.js";
export declare function resolveSessionsDir(projectRoot: string): string;
export interface SessionEntry {
    sessionId: string;
    messages: TranscriptMessage[];
    updatedAt: string;
}
/** Load session transcript; returns empty messages if missing or corrupt. */
export declare function loadSession(projectRoot: string, sessionId: string): Promise<SessionEntry>;
/**
 * Append messages and persist atomically (write to .tmp then rename).
 * Caps total messages at MAX_SESSION_MESSAGES by dropping oldest.
 */
export declare function appendSessionMessages(projectRoot: string, sessionId: string, newMessages: TranscriptMessage[]): Promise<void>;
/** Get last N turns (each turn = user + following assistant/tool sequence) for context. */
export declare function getLastTurns(messages: TranscriptMessage[], maxTurns: number): TranscriptMessage[];
/** Format session messages for context string. */
export declare function formatSessionForContext(messages: TranscriptMessage[], maxChars: number): string;
