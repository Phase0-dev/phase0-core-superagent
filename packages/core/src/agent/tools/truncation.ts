/**
 * Tool Output Truncation — Extracted from executor.ts
 *
 * Prevents unbounded output growth from flooding the context window.
 * Applied both to log entries and to tool results before returning
 * to the LLM.
 *
 * Separation rationale: Truncation is a cross-cutting concern used by
 * the executor, batch executor, tool preview, and context builder.
 * Having it isolated allows consistent truncation behavior everywhere.
 */

export const MAX_TOOL_OUTPUT_CHARS = 10_000;

/**
 * Truncate value for log storage.
 * Keeps first MAX_TOOL_OUTPUT_CHARS characters, appends indicator.
 */
export function truncateForLog(value: unknown): unknown {
    if (value === null || value === undefined) return value;
    const s = typeof value === "string" ? value : JSON.stringify(value);
    if (s.length <= MAX_TOOL_OUTPUT_CHARS) return value;
    return s.slice(0, MAX_TOOL_OUTPUT_CHARS) + "\n[... truncated ...]";
}

/**
 * Truncate output for return to LLM.
 * Same as truncateForLog but semantically distinct for potential
 * future divergence (e.g., head+tail strategy for LLM output).
 */
export function truncateOutput(out: unknown): unknown {
    if (out === null || out === undefined) return out;
    const s = typeof out === "string" ? out : JSON.stringify(out);
    if (s.length <= MAX_TOOL_OUTPUT_CHARS) return out;
    return s.slice(0, MAX_TOOL_OUTPUT_CHARS) + "\n[... truncated ...]";
}

/**
 * Promise timeout wrapper.
 * Rejects if the promise doesn't resolve within the given milliseconds.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    if (ms <= 0) return promise;
    return Promise.race([
        promise,
        new Promise<never>((_, reject) =>
            setTimeout(
                () => reject(new Error(`Tool timed out after ${ms}ms`)),
                ms,
            ),
        ),
    ]);
}
