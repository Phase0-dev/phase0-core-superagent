/**
 * Session state across calls: persist transcript (user/assistant/tool) per sessionId.
 * Atomic writes, transcript cap, and validation for robustness (Open Claw-level).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { TranscriptMessage } from "../types.js";

const SESSIONS_DIRNAME = "sessions";
const MAX_SESSION_MESSAGES = 2000;
const MAX_MESSAGE_CONTENT_CHARS = 500_000;

export function resolveSessionsDir(projectRoot: string): string {
  return path.join(projectRoot, ".phasezero", SESSIONS_DIRNAME);
}

function sessionFilePath(projectRoot: string, sessionId: string): string {
  const safe = sessionId.replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 128) || "default";
  return path.join(resolveSessionsDir(projectRoot), `${safe}.json`);
}

export interface SessionEntry {
  sessionId: string;
  messages: TranscriptMessage[];
  updatedAt: string;
}

function normalizeMessage(m: unknown): TranscriptMessage | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  const role = o.role;
  if (role !== "user" && role !== "assistant" && role !== "toolResult") return null;
  let content: string = typeof o.content === "string" ? o.content : String(o.content ?? "");
  if (content.length > MAX_MESSAGE_CONTENT_CHARS) {
    content = content.slice(0, MAX_MESSAGE_CONTENT_CHARS) + "\n[... truncated ...]";
  }
  const timestamp: string =
    typeof o.timestamp === "string" && o.timestamp
      ? o.timestamp
      : new Date().toISOString();
  return {
    role,
    content,
    timestamp,
    toolName: typeof o.toolName === "string" ? o.toolName : undefined,
    toolCallId: typeof o.toolCallId === "string" ? o.toolCallId : undefined,
  };
}

/** Load session transcript; returns empty messages if missing or corrupt. */
export async function loadSession(
  projectRoot: string,
  sessionId: string,
): Promise<SessionEntry> {
  const resolved = path.resolve(projectRoot);
  const filePath = sessionFilePath(resolved, sessionId);
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as { sessionId?: string; messages?: unknown[]; updatedAt?: string };
    const rawMessages = Array.isArray(parsed.messages) ? parsed.messages : [];
    const messages = rawMessages
      .map(normalizeMessage)
      .filter((m): m is TranscriptMessage => m !== null);
    return {
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : sessionId,
      messages,
      updatedAt:
        typeof parsed.updatedAt === "string" && parsed.updatedAt
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return {
      sessionId,
      messages: [],
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Append messages and persist atomically (write to .tmp then rename).
 * Caps total messages at MAX_SESSION_MESSAGES by dropping oldest.
 */
export async function appendSessionMessages(
  projectRoot: string,
  sessionId: string,
  newMessages: TranscriptMessage[],
): Promise<void> {
  if (newMessages.length === 0) return;
  const resolved = path.resolve(projectRoot);
  const dir = path.dirname(sessionFilePath(resolved, sessionId));
  await fs.mkdir(dir, { recursive: true });

  const normalized = newMessages
    .map((m) => normalizeMessage(m))
    .filter((m): m is TranscriptMessage => m !== null);
  if (normalized.length === 0) return;

  const entry = await loadSession(resolved, sessionId);
  entry.messages.push(...normalized);
  if (entry.messages.length > MAX_SESSION_MESSAGES) {
    entry.messages = entry.messages.slice(-MAX_SESSION_MESSAGES);
  }
  entry.updatedAt = new Date().toISOString();

  const filePath = sessionFilePath(resolved, sessionId);
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await fs.writeFile(tmpPath, JSON.stringify(entry, null, 2), "utf-8");
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

/** Get last N turns (each turn = user + following assistant/tool sequence) for context. */
export function getLastTurns(
  messages: TranscriptMessage[],
  maxTurns: number,
): TranscriptMessage[] {
  if (maxTurns <= 0) return [];
  const turns: TranscriptMessage[] = [];
  let userCount = 0;
  for (let i = messages.length - 1; i >= 0 && userCount < maxTurns; i--) {
    turns.unshift(messages[i]);
    if (messages[i].role === "user") userCount++;
  }
  return turns;
}

/** Format session messages for context string. */
export function formatSessionForContext(messages: TranscriptMessage[], maxChars: number): string {
  let out = "";
  for (const m of messages) {
    const line = `[${m.role}] ${m.content}\n`;
    if (out.length + line.length > maxChars) break;
    out += line;
  }
  return out || "";
}
