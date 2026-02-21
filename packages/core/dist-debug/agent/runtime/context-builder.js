/**
 * Context reconstruction: SOUL, IDENTITY, USER, MEMORY, AGENTS, selective memory retrieval,
 * session history, recent logs. Per-file and total char budgets with head/tail truncation (Open Claw-style).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { readRecentLogs, formatLogsForContext } from "./logger.js";
import { retrieveMemories, formatRetrievedForContext } from "./memory-retriever.js";
import { pruneSessionForContext } from "./context-pruner.js";
import { loadSession, getLastTurns, formatSessionForContext, } from "./session-store.js";
const BOOTSTRAP_FILES = [
    { file: "SOUL.md", source: "SOUL", priority: 100 },
    { file: "IDENTITY.md", source: "IDENTITY", priority: 90 },
    { file: "USER.md", source: "USER", priority: 80 },
    { file: "MEMORY.md", source: "MEMORY", priority: 70 },
    { file: "AGENTS.md", source: "AGENTS", priority: 75 },
];
const BOOTSTRAP_HEAD_RATIO = 0.7;
const BOOTSTRAP_TAIL_RATIO = 0.2;
const MIN_BOOTSTRAP_FILE_BUDGET_CHARS = 64;
/** Rough token estimate: ~4 chars per token for English. */
export function estimateTokens(text) {
    return Math.ceil((text?.length ?? 0) / 4);
}
async function readFileSafe(filePath) {
    try {
        const content = await fs.readFile(filePath, "utf-8");
        return { content, missing: false };
    }
    catch (err) {
        const code = err && typeof err === "object" && "code" in err ? err.code : undefined;
        if (code === "ENOENT")
            return { content: "", missing: true };
        return { content: "", missing: false };
    }
}
/** Per-file truncation: keep head + tail with marker (Open Claw-style). */
function trimBootstrapContent(content, fileName, maxChars) {
    const trimmed = content.trimEnd();
    if (trimmed.length <= maxChars)
        return { content: trimmed, truncated: false };
    const headChars = Math.floor(maxChars * BOOTSTRAP_HEAD_RATIO);
    const tailChars = Math.floor(maxChars * BOOTSTRAP_TAIL_RATIO);
    const head = trimmed.slice(0, headChars);
    const tail = trimmed.slice(-tailChars);
    const marker = `\n[...truncated, read ${fileName} for full content...]\n`;
    return {
        content: head + marker + tail,
        truncated: true,
    };
}
function clampToBudget(content, budget) {
    if (budget <= 0)
        return "";
    if (content.length <= budget)
        return content;
    return content.slice(0, budget - 1) + "…";
}
/**
 * Build ordered context chunks with per-file and total budget. SOUL never trimmed;
 * other files truncated with head+tail when over bootstrapMaxChars; total cap bootstrapTotalMaxChars.
 */
export async function buildContextChunks(options) {
    const { projectRoot, activeTask, maxContextTokens, maxLogEntries = 20, maxLogChars = 4000, bootstrapMaxChars = 20_000, bootstrapTotalMaxChars = 150_000, sessionId, sessionHistoryTurns = 20, memoryQuery, maxRetrievedMemoryChars = 3000, } = options;
    const resolved = path.resolve(projectRoot);
    const chunks = [];
    let remainingTotalChars = bootstrapTotalMaxChars;
    for (const { file, source, priority } of BOOTSTRAP_FILES) {
        if (remainingTotalChars < MIN_BOOTSTRAP_FILE_BUDGET_CHARS)
            break;
        const { content: raw } = await readFileSafe(path.join(resolved, file));
        if (!raw.trim())
            continue;
        const fileMaxChars = Math.min(bootstrapMaxChars, Math.max(0, remainingTotalChars));
        const { content } = trimBootstrapContent(raw.trim(), file, fileMaxChars);
        const withinBudget = clampToBudget(content, remainingTotalChars);
        if (!withinBudget)
            continue;
        remainingTotalChars = Math.max(0, remainingTotalChars - withinBudget.length);
        chunks.push({
            source,
            content: withinBudget,
            estimatedTokens: estimateTokens(withinBudget),
            priority,
        });
    }
    if (memoryQuery && remainingTotalChars > 500) {
        const memories = await retrieveMemories({
            projectRoot: resolved,
            query: memoryQuery,
            maxLongTerm: 10,
            maxShortTerm: 5,
        });
        const memFormatted = formatRetrievedForContext(memories, Math.min(maxRetrievedMemoryChars, remainingTotalChars));
        if (memFormatted) {
            chunks.push({
                source: "MEMORY",
                content: `## Retrieved memory\n${memFormatted}`,
                estimatedTokens: estimateTokens(memFormatted),
                priority: 72,
            });
            remainingTotalChars -= memFormatted.length;
        }
    }
    const taskChunk = {
        source: "TASK",
        content: activeTask.trim(),
        estimatedTokens: estimateTokens(activeTask),
        priority: 60,
    };
    if (taskChunk.content)
        chunks.push(taskChunk);
    if (sessionId && sessionHistoryTurns > 0 && remainingTotalChars > 200) {
        const entry = await loadSession(resolved, sessionId);
        const lastTurns = getLastTurns(entry.messages, sessionHistoryTurns);
        const pruned = pruneSessionForContext({
            messages: lastTurns,
            maxTurns: sessionHistoryTurns,
            maxChars: Math.min(8000, remainingTotalChars),
        });
        const sessionFormatted = formatSessionForContext(pruned, Math.min(4000, remainingTotalChars));
        if (sessionFormatted) {
            chunks.push({
                source: "SESSION",
                content: `## Session history\n${sessionFormatted}`,
                estimatedTokens: estimateTokens(sessionFormatted),
                priority: 55,
            });
        }
    }
    const logEntries = await readRecentLogs(resolved, { maxEntries: maxLogEntries });
    const logContent = formatLogsForContext(logEntries, maxLogChars);
    if (logContent) {
        chunks.push({
            source: "LOG",
            content: `## Recent interactions\n${logContent}`,
            estimatedTokens: estimateTokens(logContent),
            priority: 50,
        });
    }
    return chunks;
}
const ORDER = {
    SOUL: 0,
    IDENTITY: 1,
    USER: 2,
    AGENTS: 3,
    MEMORY: 4,
    TASK: 5,
    SESSION: 6,
    LOG: 7,
};
/**
 * Assemble final context string under maxContextTokens.
 * SOUL never trimmed; lower-priority chunks trimmed when over limit.
 */
export function assembleContext(chunks, maxContextTokens) {
    const neverTrim = new Set(["SOUL"]);
    let used = 0;
    const included = [];
    const sorted = [...chunks].sort((a, b) => b.priority - a.priority);
    for (const c of sorted) {
        if (neverTrim.has(c.source)) {
            included.push(c);
            used += c.estimatedTokens;
            continue;
        }
        if (used + c.estimatedTokens <= maxContextTokens) {
            included.push(c);
            used += c.estimatedTokens;
            continue;
        }
        const allowance = maxContextTokens - used;
        if (allowance <= 0)
            break;
        if (c.estimatedTokens <= allowance) {
            included.push(c);
            used += c.estimatedTokens;
        }
        else {
            const targetChars = allowance * 4;
            const trimmed = c.content.length <= targetChars
                ? c.content
                : c.content.slice(0, Math.floor(targetChars * 0.9)) +
                    "\n\n[... truncated for context limit ...]";
            included.push({
                ...c,
                content: trimmed,
                estimatedTokens: estimateTokens(trimmed),
            });
            used += estimateTokens(trimmed);
        }
    }
    included.sort((a, b) => (ORDER[a.source] ?? 99) - (ORDER[b.source] ?? 99));
    return included
        .map((c) => c.source === "TASK"
        ? `## Active task\n${c.content}`
        : c.source === "SESSION"
            ? c.content
            : `## ${c.source}\n${c.content}`)
        .join("\n\n---\n\n");
}
export async function buildContext(options) {
    const chunks = await buildContextChunks(options);
    return assembleContext(chunks, options.maxContextTokens);
}
//# sourceMappingURL=context-builder.js.map