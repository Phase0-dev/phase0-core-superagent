/**
 * Services — Standalone service modules ported from Crush's internal/ architecture.
 *
 * Each service is self-contained with its own types, implementation, and pubsub events.
 * This barrel export provides a single entry point for all services.
 *
 * Module map (matching Crush's internal/ directory):
 *   - pubsub/     → internal/pubsub/    (generic typed event broker)
 *   - permission/  → internal/permission/ (allowlist/denylist with interactive flow)
 *   - session/     → internal/session/    (session CRUD with todos + tokens)
 *   - message/     → internal/message/    (typed message parts + CRUD)
 */

// PubSub
export { Broker, EventType } from "./pubsub/index.js";
export type { Event, EventHandler, Subscriber, Publisher } from "./pubsub/index.js";

// Permission
export { PermissionServiceImpl } from "./permission/index.js";
export type {
    PermissionService,
    PermissionMode,
    PermissionRequest,
    PermissionGrant,
    PermissionRule,
} from "./permission/index.js";

// Session
export { SessionServiceImpl } from "./session/index.js";
export type {
    SessionService,
    Session,
    CreateSessionParams,
    TodoItem,
    TodoStatus,
} from "./session/index.js";

// Message
export { MessageServiceImpl } from "./message/index.js";
export type {
    MessageService,
    Message,
    CreateMessageParams,
    ContentPart,
    ContentPartKind,
    MessageRole,
} from "./message/index.js";
