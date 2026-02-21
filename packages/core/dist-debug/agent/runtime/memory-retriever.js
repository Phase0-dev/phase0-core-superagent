/**
 * Selective memory retrieval: query-relevant memories instead of blind injection.
 * Empty-query fallback to recency, improved scoring, per-memory cap, dedupe (Open Claw-level).
 */
import path from "node:path";
import { getLongTerm, getShortTerm, } from "./memory.js";
const MAX_SINGLE_MEMORY_CHARS = 2000;
/** Tokenize query: allow words of length >= 2 (for code: "id", "go", etc.). */
function tokenizeQuery(q) {
    return q
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
        .split(" ")
        .filter((w) => w.length >= 2);
}
/** Relevance: keyword overlap (with 2-char tokens) + recency. Exact phrase boost. */
function scoreEntry(content, query, queryTokens, createdAt) {
    const c = content.toLowerCase();
    if (queryTokens.length === 0) {
        const recency = new Date(createdAt).getTime();
        const age = Date.now() - recency;
        return Math.max(0, 1 - age / (30 * 24 * 60 * 60 * 1000));
    }
    let match = 0;
    for (const w of queryTokens) {
        if (c.includes(w))
            match += 1;
    }
    const phraseBoost = query.trim().length >= 3 && c.includes(query.toLowerCase().trim()) ? 0.2 : 0;
    const recency = new Date(createdAt).getTime();
    const age = Date.now() - recency;
    const recencyScore = Math.max(0, 1 - age / (30 * 24 * 60 * 60 * 1000));
    return (match / Math.max(1, queryTokens.length)) * 0.6 + recencyScore * 0.3 + phraseBoost;
}
/** Simple content fingerprint for dedupe (first 80 chars normalized). */
function contentFingerprint(content) {
    return content.replace(/\s+/g, " ").trim().slice(0, 80);
}
/**
 * Retrieve memories relevant to the query. If query is empty, returns by recency only.
 */
export async function retrieveMemories(options) {
    const { projectRoot, query, maxLongTerm = 15, maxShortTerm = 10, minScore = 0.05, dedupe = true, } = options;
    const resolved = path.resolve(projectRoot);
    const [longTerm, shortTerm] = await Promise.all([
        getLongTerm(resolved),
        getShortTerm(resolved),
    ]);
    const queryTokens = tokenizeQuery(query ?? "");
    const hasQuery = queryTokens.length > 0;
    const scored = [];
    for (const e of longTerm) {
        const score = scoreEntry(e.content, query, queryTokens, e.createdAt);
        if (score >= minScore) {
            scored.push({
                entry: {
                    content: e.content,
                    type: "long-term",
                    createdAt: e.createdAt,
                },
                score,
            });
        }
    }
    for (const e of shortTerm) {
        const score = scoreEntry(e.content, query, queryTokens, e.createdAt);
        if (score >= minScore) {
            scored.push({
                entry: {
                    content: e.content,
                    type: "short-term",
                    createdAt: e.createdAt,
                },
                score,
            });
        }
    }
    scored.sort((a, b) => b.score - a.score);
    if (dedupe) {
        const seen = new Set();
        const deduped = [];
        for (const s of scored) {
            const fp = contentFingerprint(s.entry.content);
            if (seen.has(fp))
                continue;
            seen.add(fp);
            deduped.push(s);
        }
        scored.length = 0;
        scored.push(...deduped);
    }
    const longSelected = scored.filter((s) => s.entry.type === "long-term").slice(0, maxLongTerm);
    const shortSelected = scored.filter((s) => s.entry.type === "short-term").slice(0, maxShortTerm);
    const combined = [...longSelected, ...shortSelected]
        .sort((a, b) => b.score - a.score)
        .map((s) => ({ ...s.entry, score: s.score }));
    return combined;
}
/** Format retrieved memories for context; cap each memory content to avoid one huge entry. */
export function formatRetrievedForContext(memories, maxChars) {
    let out = "";
    for (const m of memories) {
        const content = m.content.length > MAX_SINGLE_MEMORY_CHARS
            ? m.content.slice(0, MAX_SINGLE_MEMORY_CHARS) + "\n[... truncated ...]"
            : m.content;
        const line = `[${m.type}] ${content} (${m.createdAt})\n`;
        if (out.length + line.length > maxChars)
            break;
        out += line;
    }
    return out || "";
}
//# sourceMappingURL=memory-retriever.js.map