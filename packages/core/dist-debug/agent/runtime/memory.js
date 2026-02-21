/**
 * Memory system: .phasezero/memory/long-term.json and short-term.json.
 * Long-term for important decisions; short-term for recent task continuity.
 * Atomic writes, long-term cap, and atomic compression (Open Claw-level).
 */
import fs from "node:fs/promises";
import path from "node:path";
const MEMORY_DIRNAME = "memory";
const LONG_TERM_FILENAME = "long-term.json";
const SHORT_TERM_FILENAME = "short-term.json";
const MAX_LONG_TERM_ENTRIES = 2000;
const MAX_SHORT_TERM_ENTRIES = 100;
const DEFAULT_LONG_TERM = {
    version: 1,
    entries: [],
    updatedAt: new Date().toISOString(),
};
const DEFAULT_SHORT_TERM = {
    version: 1,
    entries: [],
    updatedAt: new Date().toISOString(),
};
function resolveMemoryDir(projectRoot) {
    return path.join(projectRoot, ".phasezero", MEMORY_DIRNAME);
}
function longTermPath(projectRoot) {
    return path.join(resolveMemoryDir(projectRoot), LONG_TERM_FILENAME);
}
function shortTermPath(projectRoot) {
    return path.join(resolveMemoryDir(projectRoot), SHORT_TERM_FILENAME);
}
function tmpPath(basePath) {
    return `${basePath}.tmp-${process.pid}-${Date.now()}`;
}
const VALID_TYPES = new Set(["decision", "fact", "preference", "event"]);
function normalizeLongEntry(e) {
    if (!e || typeof e !== "object")
        return null;
    const o = e;
    const content = typeof o.content === "string" ? o.content : String(o.content ?? "").slice(0, 50_000);
    const type = VALID_TYPES.has(o.type) ? o.type : "event";
    const createdAt = typeof o.createdAt === "string" && o.createdAt ? o.createdAt : new Date().toISOString();
    const id = typeof o.id === "string" && o.id ? o.id : `lt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const tags = Array.isArray(o.tags) ? o.tags.filter((t) => typeof t === "string") : undefined;
    return { id, content, type, createdAt, tags };
}
async function readLongTerm(projectRoot) {
    try {
        const raw = await fs.readFile(longTermPath(projectRoot), "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed?.entries && Array.isArray(parsed.entries)) {
            const entries = parsed.entries
                .map(normalizeLongEntry)
                .filter((e) => e !== null);
            return {
                version: typeof parsed.version === "number" ? parsed.version : 1,
                entries,
                updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
            };
        }
    }
    catch {
        // ignore
    }
    return { ...DEFAULT_LONG_TERM };
}
async function readShortTerm(projectRoot) {
    try {
        const raw = await fs.readFile(shortTermPath(projectRoot), "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed?.entries && Array.isArray(parsed.entries)) {
            const entries = parsed.entries
                .filter((e) => e && typeof e.content === "string" && typeof e.createdAt === "string")
                .map((e) => ({ content: e.content.slice(0, 20_000), createdAt: e.createdAt }));
            return {
                version: typeof parsed.version === "number" ? parsed.version : 1,
                entries,
                updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
            };
        }
    }
    catch {
        // ignore
    }
    return { ...DEFAULT_SHORT_TERM };
}
/** Atomic write: write to .tmp then rename. */
async function writeFileAtomic(filePath, data) {
    const tmp = tmpPath(filePath);
    try {
        await fs.writeFile(tmp, data, "utf-8");
        await fs.rename(tmp, filePath);
    }
    catch (err) {
        await fs.unlink(tmp).catch(() => { });
        throw err;
    }
}
export async function ensureMemoryDir(projectRoot) {
    await fs.mkdir(resolveMemoryDir(projectRoot), { recursive: true });
}
/** Append a decision or fact to long-term memory (atomic; cap at MAX_LONG_TERM_ENTRIES). */
export async function writeLongTerm(projectRoot, entry) {
    await ensureMemoryDir(projectRoot);
    const mem = await readLongTerm(projectRoot);
    const newEntry = {
        ...entry,
        id: `lt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        createdAt: new Date().toISOString(),
    };
    mem.entries.push(newEntry);
    if (mem.entries.length > MAX_LONG_TERM_ENTRIES) {
        mem.entries = mem.entries.slice(-MAX_LONG_TERM_ENTRIES);
    }
    mem.updatedAt = new Date().toISOString();
    await writeFileAtomic(longTermPath(projectRoot), JSON.stringify(mem, null, 2));
}
/** Append to short-term memory (atomic; cap at MAX_SHORT_TERM_ENTRIES). */
export async function writeShortTerm(projectRoot, content) {
    await ensureMemoryDir(projectRoot);
    const mem = await readShortTerm(projectRoot);
    mem.entries.push({ content: content.slice(0, 20_000), createdAt: new Date().toISOString() });
    if (mem.entries.length > MAX_SHORT_TERM_ENTRIES) {
        mem.entries = mem.entries.slice(-MAX_SHORT_TERM_ENTRIES);
    }
    mem.updatedAt = new Date().toISOString();
    await writeFileAtomic(shortTermPath(projectRoot), JSON.stringify(mem, null, 2));
}
/** Read long-term memory for context. */
export async function getLongTerm(projectRoot) {
    const mem = await readLongTerm(projectRoot);
    return mem.entries;
}
/** Read short-term memory for context. */
export async function getShortTerm(projectRoot) {
    const mem = await readShortTerm(projectRoot);
    return mem.entries;
}
/** Format long-term entries for context string. */
export function formatLongTermForContext(entries, maxChars) {
    let out = "";
    for (const e of entries.slice().reverse()) {
        const line = `- [${e.type}] ${e.content} (${e.createdAt})\n`;
        if (out.length + line.length > maxChars)
            break;
        out = line + out;
    }
    return out || "(no long-term memory yet)";
}
/** Format short-term entries for context. */
export function formatShortTermForContext(entries, maxChars) {
    let out = "";
    for (let i = entries.length - 1; i >= 0 && out.length < maxChars; i--) {
        const line = `- ${entries[i].content} (${entries[i].createdAt})\n`;
        out += line;
    }
    return out || "(no recent short-term memory)";
}
/**
 * Structured compression prompt: extracts entities, file paths, decisions as anchors.
 * This ensures compressed memories remain retrievable by keyword/entity matching.
 */
const STRUCTURED_COMPRESSION_PROMPT = `You are a memory compaction module for an AI agent. Compress the following session events into a STRUCTURED memory entry.

You MUST respond with valid JSON matching this schema:
{
  "summary": "string — concise summary of what happened (2-4 sentences)",
  "entities": ["string array — people, tools, services, projects mentioned"],
  "file_paths": ["string array — any file paths referenced"],
  "decisions": ["string array — key decisions made"],
  "errors": ["string array — errors encountered, if any"],
  "outcome": "success | partial | failure"
}

Rules:
1. ONLY include facts explicitly present in the source material. Do NOT hallucinate or infer.
2. Keep the summary fact-dense. No filler words.
3. Extract ALL file paths, entity names, and decisions — these are retrieval anchors.
4. If no errors occurred, use an empty array for errors.`;
/**
 * Compress short-term into long-term atomically.
 * OpenClaw-level features:
 *   - Structured JSON compression with entity/path extraction
 *   - Active-task protection: entries after protectAfter timestamp are not compressed
 *   - Hallucination guard in LLM prompt
 *   - Atomic writes with crash safety
 */
export async function compressShortToLong(projectRoot, options = {}) {
    const maxToCompress = options.maxToCompress ?? 20;
    const { llmProvider, protectAfter } = options;
    const [short, long] = await Promise.all([readShortTerm(projectRoot), readLongTerm(projectRoot)]);
    if (short.entries.length === 0)
        return 0;
    // Active-task protection: skip entries created after the current run started
    let compressible = short.entries;
    let protectedEntries = [];
    if (protectAfter) {
        const protectTime = new Date(protectAfter).getTime();
        compressible = short.entries.filter((e) => new Date(e.createdAt).getTime() < protectTime);
        protectedEntries = short.entries.filter((e) => new Date(e.createdAt).getTime() >= protectTime);
    }
    if (compressible.length === 0)
        return 0;
    const toCompress = compressible.slice(0, maxToCompress);
    const remainingCompressible = compressible.slice(maxToCompress);
    const newLongEntries = long.entries.slice();
    if (llmProvider && toCompress.length >= 5) {
        const textToSummarize = toCompress.map(e => e.content).join("\n---\n");
        try {
            const summaryResponse = await llmProvider.chat([
                { role: "system", content: STRUCTURED_COMPRESSION_PROMPT },
                { role: "user", content: textToSummarize }
            ], { jsonMode: true });
            const rawContent = summaryResponse.choices[0]?.message?.content;
            if (rawContent) {
                let parsed;
                try {
                    parsed = JSON.parse(rawContent);
                }
                catch {
                    const match = rawContent.match(/\{[\s\S]*\}/);
                    if (match)
                        parsed = JSON.parse(match[0]);
                }
                if (parsed?.summary) {
                    // Build structured content string with anchors
                    const anchors = [];
                    if (Array.isArray(parsed.entities) && parsed.entities.length > 0) {
                        anchors.push(`Entities: ${parsed.entities.join(", ")}`);
                    }
                    if (Array.isArray(parsed.file_paths) && parsed.file_paths.length > 0) {
                        anchors.push(`Files: ${parsed.file_paths.join(", ")}`);
                    }
                    if (Array.isArray(parsed.decisions) && parsed.decisions.length > 0) {
                        anchors.push(`Decisions: ${parsed.decisions.join("; ")}`);
                    }
                    if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
                        anchors.push(`Errors: ${parsed.errors.join("; ")}`);
                    }
                    const structuredContent = [
                        `Summary: ${parsed.summary}`,
                        ...anchors,
                        `Outcome: ${parsed.outcome || "unknown"}`,
                    ].join("\n");
                    // Determine memory type from outcome
                    const memType = parsed.outcome === "failure" ? "event" :
                        (parsed.decisions?.length > 0 ? "decision" : "fact");
                    newLongEntries.push({
                        id: `lt-sum-${Date.now()}`,
                        content: structuredContent,
                        type: memType,
                        createdAt: new Date().toISOString(),
                        tags: [
                            "semantic-summary",
                            "compressed-from-short",
                            "structured",
                            ...(parsed.outcome ? [`outcome:${parsed.outcome}`] : []),
                        ],
                    });
                }
                else {
                    // Fallback: use raw summary text
                    newLongEntries.push({
                        id: `lt-sum-${Date.now()}`,
                        content: `Summary: ${rawContent.slice(0, 2000)}`,
                        type: "event",
                        createdAt: new Date().toISOString(),
                        tags: ["semantic-summary", "compressed-from-short"],
                    });
                }
            }
        }
        catch (err) {
            console.warn("Semantic memory compression failed, falling back to raw append:", err);
            for (const e of toCompress) {
                newLongEntries.push({
                    id: `lt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                    content: e.content,
                    type: "event",
                    createdAt: e.createdAt,
                    tags: ["compressed-from-short"],
                });
            }
        }
    }
    else {
        for (const e of toCompress) {
            newLongEntries.push({
                id: `lt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                content: e.content,
                type: "event",
                createdAt: e.createdAt,
                tags: ["compressed-from-short"],
            });
        }
    }
    if (newLongEntries.length > MAX_LONG_TERM_ENTRIES) {
        long.entries = newLongEntries.slice(-MAX_LONG_TERM_ENTRIES);
    }
    else {
        long.entries = newLongEntries;
    }
    long.updatedAt = new Date().toISOString();
    // Keep protected + remaining compressible entries in short-term
    const newShort = {
        version: short.version,
        entries: [...remainingCompressible, ...protectedEntries],
        updatedAt: new Date().toISOString(),
    };
    const lp = longTermPath(projectRoot);
    const sp = shortTermPath(projectRoot);
    await writeFileAtomic(lp, JSON.stringify(long, null, 2));
    await writeFileAtomic(sp, JSON.stringify(newShort, null, 2));
    return toCompress.length;
}
/** Initialize memory files with empty state (e.g. after bootstrap). */
export async function initializeMemory(projectRoot) {
    await ensureMemoryDir(projectRoot);
    const longPath = longTermPath(projectRoot);
    const shortPath = shortTermPath(projectRoot);
    await writeFileAtomic(longPath, JSON.stringify(DEFAULT_LONG_TERM, null, 2));
    await writeFileAtomic(shortPath, JSON.stringify(DEFAULT_SHORT_TERM, null, 2));
}
//# sourceMappingURL=memory.js.map