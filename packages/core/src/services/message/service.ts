/**
 * Message Service Implementation — Ported from Crush's internal/message/message.go (329 lines)
 *
 * Crush uses SQLite for message persistence with typed content parts.
 * This TypeScript port uses JSON file storage (one file per session's messages)
 * with the same interface, enabling future SQLite migration.
 *
 * Key patterns from message.go:
 *   - Messages stored per-session
 *   - Typed content parts serialized/deserialized
 *   - PubSub events on create/update/delete
 *   - Atomic writes for data integrity
 */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Broker, EventType } from "../pubsub/index.js";
import type { Event } from "../pubsub/types.js";
import type {
    ContentPart,
    CreateMessageParams,
    Message,
    MessageService,
} from "./types.js";

export type { MessageService, Message, CreateMessageParams, ContentPart };

// ─── Storage Path ────────────────────────────────────────────────────────────

function messagesDir(projectRoot: string): string {
    return path.join(projectRoot, ".phasezero", "messages");
}

function messagesPath(projectRoot: string, sessionId: string): string {
    return path.join(messagesDir(projectRoot), `${sessionId}.json`);
}

// ─── MessageServiceImpl (from message.go:80-329) ─────────────────────────────

export class MessageServiceImpl implements MessageService {
    private projectRoot: string;

    /** PubSub broker for message events. */
    readonly events = new Broker<Message>();

    constructor(projectRoot: string) {
        this.projectRoot = projectRoot;
    }

    // ── Create (from message.go:85-120) ──────────────────────────────────

    async create(sessionId: string, params: CreateMessageParams): Promise<Message> {
        const messages = await this.loadMessages(sessionId);
        const now = new Date().toISOString();

        const message: Message = {
            id: crypto.randomUUID(),
            sessionId,
            role: params.role,
            parts: params.parts,
            model: params.model,
            tokenUsage: params.tokenUsage,
            createdAt: now,
            updatedAt: now,
        };

        messages.push(message);
        await this.saveMessages(sessionId, messages);
        this.events.publishCreated(message);
        return message;
    }

    // ── List (from message.go:122-145) ───────────────────────────────────

    async list(sessionId: string): Promise<Message[]> {
        return this.loadMessages(sessionId);
    }

    // ── Get (from message.go:147-165) ────────────────────────────────────

    async get(sessionId: string, messageId: string): Promise<Message | undefined> {
        const messages = await this.loadMessages(sessionId);
        return messages.find(m => m.id === messageId);
    }

    // ── Update (from message.go:167-190) ─────────────────────────────────

    async update(sessionId: string, messageId: string, parts: ContentPart[]): Promise<Message> {
        const messages = await this.loadMessages(sessionId);
        const idx = messages.findIndex(m => m.id === messageId);
        if (idx === -1) throw new Error(`Message not found: ${messageId}`);

        messages[idx].parts = parts;
        messages[idx].updatedAt = new Date().toISOString();

        await this.saveMessages(sessionId, messages);
        this.events.publishUpdated(messages[idx]);
        return messages[idx];
    }

    // ── Delete (from message.go:192-210) ──────────────────────────────────

    async delete(sessionId: string, messageId: string): Promise<void> {
        const messages = await this.loadMessages(sessionId);
        const idx = messages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const deleted = messages.splice(idx, 1)[0];
        await this.saveMessages(sessionId, messages);
        this.events.publishDeleted(deleted);
    }

    // ── Delete All (from message.go:212-230) ─────────────────────────────

    async deleteAll(sessionId: string): Promise<void> {
        try {
            await fs.unlink(messagesPath(this.projectRoot, sessionId));
        } catch { /* file doesn't exist */ }
    }

    // ── Count (from message.go:232-250) ──────────────────────────────────

    async count(sessionId: string): Promise<number> {
        const messages = await this.loadMessages(sessionId);
        return messages.length;
    }

    // ── Subscribe (Subscriber<Message> interface) ────────────────────────

    subscribe(): AsyncIterable<Event<Message>> {
        throw new Error("Use events.subscribe() for callback-based subscription");
    }

    // ── Private: Persistence ─────────────────────────────────────────────

    private async loadMessages(sessionId: string): Promise<Message[]> {
        try {
            const raw = await fs.readFile(messagesPath(this.projectRoot, sessionId), "utf-8");
            return JSON.parse(raw) as Message[];
        } catch {
            return [];
        }
    }

    private async saveMessages(sessionId: string, messages: Message[]): Promise<void> {
        const dir = messagesDir(this.projectRoot);
        await fs.mkdir(dir, { recursive: true });
        // Atomic write
        const tempPath = messagesPath(this.projectRoot, sessionId) + ".tmp";
        const finalPath = messagesPath(this.projectRoot, sessionId);
        await fs.writeFile(tempPath, JSON.stringify(messages, null, 2), "utf-8");
        await fs.rename(tempPath, finalPath);
    }

    // ── Cleanup ──────────────────────────────────────────────────────────

    close(): void {
        this.events.close();
    }
}
