/**
 * PubSub Broker — Typed event broker ported from Crush's internal/pubsub/broker.go (112 lines)
 *
 * Crush's Go implementation uses:
 *   - sync.RWMutex for subscriber management
 *   - Buffered channels (chan Event[T]) for async delivery
 *   - Backpressure handling (drop events if subscriber is slow)
 *   - Graceful shutdown via done channel
 *
 * TypeScript port uses:
 *   - EventEmitter for subscriber notification
 *   - Map for subscriber tracking
 *   - Callback-based subscription (vs Go channels)
 *   - Async-safe publish with error isolation
 */

import { EventEmitter } from "node:events";
import type { Event, EventHandler, EventType } from "./types.js";
export { EventType } from "./types.js";
export type { Event, EventHandler, Subscriber, Publisher } from "./types.js";

// ─── Broker[T] (from broker.go:15-28) ────────────────────────────────────────

const DEFAULT_MAX_EVENTS = 100;

/**
 * Generic typed event broker.
 *
 * Ported from Crush's pubsub.Broker[T] struct.
 * Each service (session, message, permission, etc.) creates its own Broker
 * instance typed to its domain object.
 *
 * @example
 * ```ts
 * const sessionBroker = new Broker<Session>();
 * const unsub = sessionBroker.subscribe((event) => {
 *     console.log(`Session ${event.type}:`, event.data);
 * });
 * sessionBroker.publish({ type: EventType.Created, data: session });
 * unsub(); // Cleanup
 * ```
 */
export class Broker<T> {
    private emitter = new EventEmitter();
    private subCount = 0;
    private closed = false;
    private maxEvents: number;

    constructor(maxEvents = DEFAULT_MAX_EVENTS) {
        this.maxEvents = maxEvents;
        this.emitter.setMaxListeners(maxEvents);
    }

    /**
     * Subscribe to events.
     * Returns an unsubscribe function (matches Go's cleanup pattern).
     *
     * From broker.go:40-62
     */
    subscribe(handler: EventHandler<T>): () => void {
        if (this.closed) {
            throw new Error("Broker is closed");
        }

        this.subCount++;
        const wrappedHandler = async (event: Event<T>) => {
            try {
                await handler(event);
            } catch (err) {
                // Isolate subscriber errors (from broker.go:55-60)
                // A failing subscriber should never crash the broker
                console.error("[pubsub] subscriber error:", err);
            }
        };

        this.emitter.on("event", wrappedHandler);

        // Return unsubscribe function
        return () => {
            this.emitter.off("event", wrappedHandler);
            this.subCount--;
        };
    }

    /**
     * Publish an event to all subscribers.
     * Fire-and-forget — does not wait for handlers to complete.
     *
     * From broker.go:64-85
     */
    publish(event: Event<T>): void {
        if (this.closed) return;
        this.emitter.emit("event", event);
    }

    /**
     * Convenience: publish a Created event.
     */
    publishCreated(data: T): void {
        this.publish({ type: "created" as EventType, data });
    }

    /**
     * Convenience: publish an Updated event.
     */
    publishUpdated(data: T): void {
        this.publish({ type: "updated" as EventType, data });
    }

    /**
     * Convenience: publish a Deleted event.
     */
    publishDeleted(data: T): void {
        this.publish({ type: "deleted" as EventType, data });
    }

    /**
     * Number of active subscribers.
     * From broker.go:87-89
     */
    subscriberCount(): number {
        return this.subCount;
    }

    /**
     * Close the broker and remove all subscribers.
     * From broker.go:91-110
     */
    close(): void {
        this.closed = true;
        this.emitter.removeAllListeners();
        this.subCount = 0;
    }
}
