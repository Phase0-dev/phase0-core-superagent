const CHARS_PER_TOKEN_ESTIMATE = 4;
const DEFAULT_SOFT_TRIM_HEAD = 2000;
const DEFAULT_SOFT_TRIM_TAIL = 1000;
/**
 * Prune session to last N turns and optionally trim long tool result content (head+tail).
 */
export function pruneSessionForContext(options) {
    const { messages, maxTurns, maxChars, softTrimToolResultChars = 4000, } = options;
    let turns = 0;
    const from = [];
    for (let i = messages.length - 1; i >= 0 && turns < maxTurns; i--) {
        from.unshift(i);
        if (messages[i].role === "user")
            turns++;
    }
    let out = from.map((i) => messages[i]);
    let totalChars = 0;
    const head = Math.floor(softTrimToolResultChars * 0.6);
    const tail = Math.floor(softTrimToolResultChars * 0.4);
    const trimmed = [];
    for (const m of out) {
        if (totalChars >= maxChars)
            break;
        if (m.role === "toolResult" && m.content.length > softTrimToolResultChars) {
            const content = m.content.slice(0, head) +
                "\n\n[... trimmed ...]\n\n" +
                m.content.slice(-tail);
            trimmed.push({ ...m, content });
            totalChars += content.length;
        }
        else {
            trimmed.push(m);
            totalChars += m.content.length;
        }
    }
    return trimmed;
}
export function estimateContextChars(messages) {
    return messages.reduce((sum, m) => sum + m.content.length, 0);
}
//# sourceMappingURL=context-pruner.js.map