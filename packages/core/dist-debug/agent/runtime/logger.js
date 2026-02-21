/**
 * Persistent interaction logging: append-only JSONL in .phasezero/logs/
 * Sanitized entries (truncation, no circular refs) and safe parse in readRecentLogs (Open Claw-level).
 */
import fs from "node:fs/promises";
import path from "node:path";
const LOGS_DIRNAME = "logs";
const MAX_USER_INPUT_CHARS = 50_000;
const MAX_FINAL_OUTPUT_CHARS = 100_000;
const MAX_REASONING_CHARS = 20_000;
const MAX_STEP_CONTENT_CHARS = 15_000;
const MAX_MESSAGE_CONTENT_CHARS = 10_000;
const MAX_TOOL_CALLS_LOGGED = 50;
function truncate(s, max) {
    if (s.length <= max)
        return s;
    return s.slice(0, max) + "\n[... truncated ...]";
}
function sanitizeStep(step) {
    return {
        stepIndex: step.stepIndex,
        reasoning: step.reasoning !== undefined ? truncate(step.reasoning, MAX_REASONING_CHARS) : undefined,
        toolCalls: (step.toolCalls ?? []).slice(0, MAX_TOOL_CALLS_LOGGED).map((t) => ({
            ...t,
            input: typeof t.input === "object" && t.input !== null ? t.input : t.input,
            output: t.output !== undefined ? truncate(String(t.output), MAX_STEP_CONTENT_CHARS) : undefined,
        })),
        toolResults: (step.toolResults ?? []).map((r) => ({
            toolId: r.toolId,
            output: r.output !== undefined ? truncate(String(r.output), MAX_STEP_CONTENT_CHARS) : undefined,
            error: r.error !== undefined ? truncate(r.error, 2000) : undefined,
        })),
        reflection: step.reflection !== undefined ? truncate(step.reflection, MAX_STEP_CONTENT_CHARS) : undefined,
        done: step.done,
    };
}
/** Produce a log-safe copy of the entry (truncated fields, no circular refs). */
function sanitizeEntry(entry) {
    const safe = {
        timestamp: entry.timestamp,
        sessionId: entry.sessionId,
        runId: entry.runId,
        userInput: truncate(entry.userInput ?? "", MAX_USER_INPUT_CHARS),
        reasoning: entry.reasoning !== undefined ? truncate(entry.reasoning, MAX_REASONING_CHARS) : undefined,
        toolCalls: (entry.toolCalls ?? []).slice(0, MAX_TOOL_CALLS_LOGGED).map((t) => ({
            ...t,
            output: t.output !== undefined ? truncate(String(t.output), MAX_STEP_CONTENT_CHARS) : t.output,
        })),
        finalOutput: entry.finalOutput !== undefined ? truncate(entry.finalOutput, MAX_FINAL_OUTPUT_CHARS) : undefined,
        error: entry.error !== undefined ? truncate(entry.error, 5000) : undefined,
        metadata: entry.metadata,
        steps: (entry.steps ?? []).map(sanitizeStep),
        messages: (entry.messages ?? []).slice(-30).map((m) => ({
            ...m,
            content: truncate(m.content, MAX_MESSAGE_CONTENT_CHARS),
        })),
    };
    return safe;
}
export function resolveLogsDir(projectRoot) {
    return path.join(projectRoot, ".phasezero", LOGS_DIRNAME);
}
function logFileName() {
    const d = new Date();
    return `interactions-${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}.jsonl`;
}
/** Append one interaction to the daily log file. Sanitizes entry to avoid huge/circular payloads. */
export async function logInteraction(projectRoot, entry) {
    const dir = resolveLogsDir(projectRoot);
    await fs.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, logFileName());
    const safe = sanitizeEntry(entry);
    let line;
    try {
        line = JSON.stringify(safe) + "\n";
    }
    catch {
        line = JSON.stringify({
            timestamp: safe.timestamp,
            sessionId: safe.sessionId,
            runId: safe.runId,
            userInput: truncate(safe.userInput, 1000),
            error: "Log serialization failed (circular or non-serializable)",
        }) + "\n";
    }
    await fs.appendFile(filePath, line, "utf-8");
}
/** Read recent log entries from daily files (newest first). Handles malformed filenames/dates. */
export async function readRecentLogs(projectRoot, options = {}) {
    const maxEntries = options.maxEntries ?? 50;
    const maxDays = options.maxDays ?? 3;
    const dir = resolveLogsDir(projectRoot);
    let files;
    try {
        files = await fs.readdir(dir);
    }
    catch {
        return [];
    }
    const jsonlFiles = files
        .filter((f) => f.startsWith("interactions-") && f.endsWith(".jsonl"))
        .sort()
        .reverse();
    const entries = [];
    const cutoff = Date.now() - maxDays * 24 * 60 * 60 * 1000;
    for (const f of jsonlFiles) {
        const match = f.match(/interactions-(\d{4})-(\d{2})-(\d{2})/);
        const fileDate = match
            ? new Date(`${match[1]}-${match[2]}-${match[3]}`).getTime()
            : 0;
        if (fileDate > 0 && fileDate < cutoff)
            break;
        const raw = await fs.readFile(path.join(dir, f), "utf-8").catch(() => "");
        const lines = raw.split("\n").filter((l) => l.trim());
        for (let i = lines.length - 1; i >= 0 && entries.length < maxEntries; i--) {
            try {
                const e = JSON.parse(lines[i]);
                if (e && typeof e === "object" && e.timestamp && e.userInput !== undefined)
                    entries.push(e);
            }
            catch {
                // skip malformed lines
            }
        }
        if (entries.length >= maxEntries)
            break;
    }
    return entries.reverse();
}
/** Format recent logs into a single context string for the context builder. */
export function formatLogsForContext(entries, maxChars) {
    let out = "";
    for (const e of entries) {
        const block = `[${e.timestamp}] User: ${e.userInput}\n${e.reasoning ? `Reasoning: ${e.reasoning}\n` : ""}${e.finalOutput ? `Output: ${e.finalOutput}\n` : ""}`;
        if (out.length + block.length > maxChars)
            break;
        out += block;
    }
    return out;
}
//# sourceMappingURL=logger.js.map