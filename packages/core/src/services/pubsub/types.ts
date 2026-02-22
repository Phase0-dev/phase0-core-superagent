/**
 * PubSub Event Types — Ported from Crush's internal/pubsub/events.go (29 lines)
 *
 * Defines the core event contract for all services:
 *   - EventType enum (Created, Updated, Deleted)
 *   - Event wrapper with type + data
 *   - Subscriber/Publisher interfaces
 */

// ─── Event Types (from events.go:6-10) ───────────────────────────────────────

export enum EventType {
    Created = "created",
    Updated = "updated",
    Deleted = "deleted",
}

// ─── Event Wrapper (from events.go:12-15) ────────────────────────────────────

export interface Event<T> {
    type: EventType;
    data: T;
}

// ─── Service Interfaces (from events.go:17-28) ──────────────────────────────

/**
 * Subscriber interface — any service that can receive events.
 * Ported from Crush's pubsub.Subscriber[T] interface.
 */
export interface Subscriber<T> {
    subscribe(): AsyncIterable<Event<T>>;
}

/**
 * Publisher interface — any service that emits events.
 * Ported from Crush's pubsub.Publisher[T] interface.
 */
export interface Publisher<T> {
    publish(event: Event<T>): void;
}

/**
 * Callback-based subscription — simpler than AsyncIterable for TypeScript usage.
 */
export type EventHandler<T> = (event: Event<T>) => void | Promise<void>;
