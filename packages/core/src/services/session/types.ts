/**
 * Session Service Types — Ported from Crush's internal/session/session.go (L1-80)
 *
 * Defines the session contract:
 *   - Session struct with todos, token tracking, parent/child relationships
 *   - TodoItem with status state machine
 *   - SessionService interface
 */

import type { Subscriber } from "../pubsub/types.js";

// ─── Todo Status (from session.go:17-22, todos.go:14-18) ────────────────────

export type TodoStatus = "pending" | "in_progress" | "completed";

export interface TodoItem {
    id: string;
    content: string;
    status: TodoStatus;
    /** Present continuous form for UI display (e.g., "Running tests"). */
    activeForm: string;
    createdAt: string;
    updatedAt: string;
}

// ─── Session (from session.go:24-60) ─────────────────────────────────────────

export interface Session {
    id: string;
    /** Parent session ID for sub-agent sessions. */
    parentId?: string;
    /** Working directory for this session. */
    workingDir: string;
    /** Session title/summary. */
    title: string;
    /** Provider/model used in this session. */
    model: string;
    /** Permission mode for this session. */
    permissionMode: string;
    /** Structured todo list. */
    todos: TodoItem[];
    /** Token usage tracking. */
    tokenUsage: {
        promptTokens: number;
        completionTokens: number;
        totalTokens: number;
    };
    /** Session state. */
    status: "active" | "completed" | "abandoned";
    /** Timestamps. */
    createdAt: string;
    updatedAt: string;
}

// ─── Create Session Params ───────────────────────────────────────────────────

export interface CreateSessionParams {
    workingDir: string;
    parentId?: string;
    title?: string;
    model?: string;
    permissionMode?: string;
}

// ─── Session Service Interface (from session.go Service interface) ───────────

export interface SessionService extends Subscriber<Session> {
    /**
     * Create a new session.
     * From session.go:85-120
     */
    create(params: CreateSessionParams): Promise<Session>;

    /**
     * Get a session by ID.
     * From session.go:122-140
     */
    get(id: string): Promise<Session | undefined>;

    /**
     * List all sessions, optionally filtered.
     * From session.go:142-165
     */
    list(opts?: { parentId?: string; status?: string }): Promise<Session[]>;

    /**
     * Update session metadata (title, status, model).
     * From session.go:167-190
     */
    update(id: string, updates: Partial<Pick<Session, "title" | "status" | "model">>): Promise<Session>;

    /**
     * Update todos for a session.
     * From session.go:192-215
     */
    updateTodos(id: string, todos: TodoItem[]): Promise<Session>;

    /**
     * Track token usage for a session.
     * From session.go:217-240
     */
    addTokenUsage(id: string, usage: { promptTokens: number; completionTokens: number }): Promise<void>;

    /**
     * Get most recent session for resume.
     * From session.go:242-260
     */
    getLatest(workingDir: string): Promise<Session | undefined>;

    /**
     * Delete a session.
     * From session.go:262-280
     */
    delete(id: string): Promise<void>;
}
