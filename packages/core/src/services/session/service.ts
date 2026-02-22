/**
 * Session Service Implementation — Ported from Crush's internal/session/session.go (283 lines)
 *
 * Crush uses SQLite via sqlc for persistence. This TypeScript port starts with
 * JSON file storage (matching Phase0's current approach) but exposes the same
 * interface so we can swap to SQLite (better-sqlite3) later without changing consumers.
 *
 * Key patterns from session.go:
 *   - Todos stored directly on Session object (not separate table)
 *   - Token usage accumulates across the session
 *   - Parent/child relationships for sub-agent sessions  
 *   - PubSub events on create/update/delete for UI sync
 */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Broker, EventType } from "../pubsub/index.js";
import type { Event, EventHandler } from "../pubsub/types.js";
import type {
    CreateSessionParams,
    Session,
    SessionService,
    TodoItem,
} from "./types.js";

export type { SessionService, Session, CreateSessionParams, TodoItem };

// ─── Storage Path ────────────────────────────────────────────────────────────

function sessionsDir(projectRoot: string): string {
    return path.join(projectRoot, ".phasezero", "sessions");
}

function sessionPath(projectRoot: string, id: string): string {
    return path.join(sessionsDir(projectRoot), `${id}.json`);
}

// ─── SessionServiceImpl (from session.go:75-283) ─────────────────────────────

export class SessionServiceImpl implements SessionService {
    private projectRoot: string;

    /** PubSub broker for session events. */
    readonly events = new Broker<Session>();

    constructor(projectRoot: string) {
        this.projectRoot = projectRoot;
    }

    // ── Create (from session.go:85-120) ──────────────────────────────────

    async create(params: CreateSessionParams): Promise<Session> {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();

        const session: Session = {
            id,
            parentId: params.parentId,
            workingDir: params.workingDir,
            title: params.title ?? "New Session",
            model: params.model ?? "unknown",
            permissionMode: params.permissionMode ?? "default",
            todos: [],
            tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
            status: "active",
            createdAt: now,
            updatedAt: now,
        };

        await this.save(session);
        this.events.publishCreated(session);
        return session;
    }

    // ── Get (from session.go:122-140) ────────────────────────────────────

    async get(id: string): Promise<Session | undefined> {
        try {
            const raw = await fs.readFile(sessionPath(this.projectRoot, id), "utf-8");
            return JSON.parse(raw) as Session;
        } catch {
            return undefined;
        }
    }

    // ── List (from session.go:142-165) ───────────────────────────────────

    async list(opts?: { parentId?: string; status?: string }): Promise<Session[]> {
        const dir = sessionsDir(this.projectRoot);
        try {
            const files = await fs.readdir(dir);
            const sessions: Session[] = [];

            for (const file of files) {
                if (!file.endsWith(".json")) continue;
                try {
                    const raw = await fs.readFile(path.join(dir, file), "utf-8");
                    const session = JSON.parse(raw) as Session;

                    if (opts?.parentId && session.parentId !== opts.parentId) continue;
                    if (opts?.status && session.status !== opts.status) continue;

                    sessions.push(session);
                } catch { /* skip corrupt files */ }
            }

            // Sort by most recent first
            sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
            return sessions;
        } catch {
            return [];
        }
    }

    // ── Update (from session.go:167-190) ─────────────────────────────────

    async update(
        id: string,
        updates: Partial<Pick<Session, "title" | "status" | "model">>,
    ): Promise<Session> {
        const session = await this.get(id);
        if (!session) throw new Error(`Session not found: ${id}`);

        if (updates.title !== undefined) session.title = updates.title;
        if (updates.status !== undefined) session.status = updates.status;
        if (updates.model !== undefined) session.model = updates.model;
        session.updatedAt = new Date().toISOString();

        await this.save(session);
        this.events.publishUpdated(session);
        return session;
    }

    // ── Update Todos (from session.go:192-215) ───────────────────────────

    async updateTodos(id: string, todos: TodoItem[]): Promise<Session> {
        const session = await this.get(id);
        if (!session) throw new Error(`Session not found: ${id}`);

        session.todos = todos;
        session.updatedAt = new Date().toISOString();

        await this.save(session);
        this.events.publishUpdated(session);
        return session;
    }

    // ── Token Usage (from session.go:217-240) ────────────────────────────

    async addTokenUsage(
        id: string,
        usage: { promptTokens: number; completionTokens: number },
    ): Promise<void> {
        const session = await this.get(id);
        if (!session) return;

        session.tokenUsage.promptTokens += usage.promptTokens;
        session.tokenUsage.completionTokens += usage.completionTokens;
        session.tokenUsage.totalTokens += usage.promptTokens + usage.completionTokens;
        session.updatedAt = new Date().toISOString();

        await this.save(session);
    }

    // ── Get Latest (from session.go:242-260) ─────────────────────────────

    async getLatest(workingDir: string): Promise<Session | undefined> {
        const sessions = await this.list({ status: "active" });
        return sessions.find(s => s.workingDir === workingDir);
    }

    // ── Delete (from session.go:262-280) ─────────────────────────────────

    async delete(id: string): Promise<void> {
        const session = await this.get(id);
        try {
            await fs.unlink(sessionPath(this.projectRoot, id));
            if (session) {
                this.events.publishDeleted(session);
            }
        } catch { /* already deleted */ }
    }

    // ── Subscribe (Subscriber<Session> interface) ────────────────────────

    subscribe(): AsyncIterable<Event<Session>> {
        // For TypeScript, expose a callback-based subscription via events broker
        throw new Error("Use events.subscribe() for callback-based subscription");
    }

    // ── Private: Persistence ─────────────────────────────────────────────

    private async save(session: Session): Promise<void> {
        const dir = sessionsDir(this.projectRoot);
        await fs.mkdir(dir, { recursive: true });
        // Atomic write: write to temp file then rename (from Crush's storage pattern)
        const tempPath = sessionPath(this.projectRoot, session.id) + ".tmp";
        const finalPath = sessionPath(this.projectRoot, session.id);
        await fs.writeFile(tempPath, JSON.stringify(session, null, 2), "utf-8");
        await fs.rename(tempPath, finalPath);
    }

    // ── Cleanup ──────────────────────────────────────────────────────────

    close(): void {
        this.events.close();
    }
}
