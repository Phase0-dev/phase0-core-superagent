/**
 * Message Service Types — Ported from Crush's internal/message/message.go (L1-80)
 *
 * Defines the message contract:
 *   - Message struct with typed content parts (from message.go:15-50)
 *   - ContentPart union type (Reasoning, Text, ImageURL, Binary, ToolCall, ToolResult)
 *   - MessageService interface
 */

import type { Subscriber } from "../pubsub/types.js";

// ─── Content Part Types (from message.go:15-50) ─────────────────────────────

export type ContentPartKind =
    | "reasoning"
    | "text"
    | "image_url"
    | "binary"
    | "tool_call"
    | "tool_result"
    | "finish";

export interface ReasoningPart {
    kind: "reasoning";
    content: string;
}

export interface TextPart {
    kind: "text";
    content: string;
}

export interface ImageURLPart {
    kind: "image_url";
    url: string;
    mimeType?: string;
}

export interface BinaryPart {
    kind: "binary";
    data: string; // base64
    mimeType: string;
}

export interface ToolCallPart {
    kind: "tool_call";
    id: string;
    name: string;
    arguments: string; // JSON string
}

export interface ToolResultPart {
    kind: "tool_result";
    toolCallId: string;
    content: string;
    isError?: boolean;
}

export interface FinishPart {
    kind: "finish";
    reason: "end_turn" | "max_tokens" | "stop" | "tool_use";
}

export type ContentPart =
    | ReasoningPart
    | TextPart
    | ImageURLPart
    | BinaryPart
    | ToolCallPart
    | ToolResultPart
    | FinishPart;

// ─── Message Role (standard LLM roles) ──────────────────────────────────────

export type MessageRole = "system" | "user" | "assistant" | "tool";

// ─── Message (from message.go:52-75) ─────────────────────────────────────────

export interface Message {
    id: string;
    sessionId: string;
    role: MessageRole;
    /** Typed content parts (vs Crush's raw Content []Part). */
    parts: ContentPart[];
    /** Model used for this message (assistant messages only). */
    model?: string;
    /** Token usage for this message. */
    tokenUsage?: {
        promptTokens: number;
        completionTokens: number;
    };
    createdAt: string;
    updatedAt: string;
}

// ─── Create Message Params ───────────────────────────────────────────────────

export interface CreateMessageParams {
    role: MessageRole;
    parts: ContentPart[];
    model?: string;
    tokenUsage?: {
        promptTokens: number;
        completionTokens: number;
    };
}

// ─── Message Service Interface (from message.go Service interface) ───────────

export interface MessageService extends Subscriber<Message> {
    /**
     * Create a new message in a session.
     * From message.go:85-120
     */
    create(sessionId: string, params: CreateMessageParams): Promise<Message>;

    /**
     * List all messages for a session, in order.
     * From message.go:122-145
     */
    list(sessionId: string): Promise<Message[]>;

    /**
     * Get a specific message by ID.
     * From message.go:147-165
     */
    get(sessionId: string, messageId: string): Promise<Message | undefined>;

    /**
     * Update a message (e.g., appending streaming content parts).
     * From message.go:167-190
     */
    update(sessionId: string, messageId: string, parts: ContentPart[]): Promise<Message>;

    /**
     * Delete a message.
     * From message.go:192-210
     */
    delete(sessionId: string, messageId: string): Promise<void>;

    /**
     * Delete all messages for a session (used for compaction/reset).
     * From message.go:212-230
     */
    deleteAll(sessionId: string): Promise<void>;

    /**
     * Count messages in a session.
     * From message.go:232-250
     */
    count(sessionId: string): Promise<number>;
}
