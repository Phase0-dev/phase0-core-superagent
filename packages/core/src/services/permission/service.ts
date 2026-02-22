/**
 * Permission Service Implementation — Ported from Crush's internal/permission/permission.go (248 lines)
 *
 * Crush's Go implementation uses:
 *   - sync.Mutex for concurrent grant management
 *   - pubsub.Broker for event broadcasting (request created, granted, denied)
 *   - Map of pending requests with response channels (go channels → Promise resolve)
 *   - Allowlist/denylist with glob pattern matching
 *   - Session-level auto-approve flag
 *
 * TypeScript port:
 *   - Broker<PermissionRequest> for event broadcasting
 *   - Map of pending requests with Promise resolve/reject
 *   - minimatch-compatible glob patterns for allow/deny rules
 *   - Set for auto-approved sessions
 */

import { Broker, EventType } from "../pubsub/index.js";
import type {
    PermissionGrant,
    PermissionMode,
    PermissionRequest,
    PermissionRule,
    PermissionService,
} from "./types.js";

export type { PermissionService, PermissionMode, PermissionRequest, PermissionGrant, PermissionRule };

// ─── Glob Pattern Matching (simplified, no external dependency) ──────────────

function matchGlob(pattern: string, value: string): boolean {
    if (pattern === "*") return true;
    if (pattern === value) return true;

    // Simple glob: convert * to regex
    const regexStr = "^" + pattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".")
        + "$";
    return new RegExp(regexStr, "i").test(value);
}

// ─── Pending Request Tracker ─────────────────────────────────────────────────

interface PendingRequest {
    request: PermissionRequest;
    resolve: (granted: boolean) => void;
}

// ─── Safe Read-Only Tools (auto-approve without prompting) ───────────────────

const SAFE_READ_TOOLS = new Set([
    "file_read", "file_grep", "file_glob",
]);

// ─── PermissionServiceImpl (from permission.go:58-248) ───────────────────────

export class PermissionServiceImpl implements PermissionService {
    private mode: PermissionMode = "default";
    private allowRules: PermissionRule[] = [];
    private denyRules: PermissionRule[] = [];
    private grants: PermissionGrant[] = [];
    private autoApprovedSessions = new Set<string>();
    private pendingRequests = new Map<string, PendingRequest>();
    private requestIdCounter = 0;

    /** PubSub broker for permission events — UI subscribes to show prompts. */
    readonly events = new Broker<PermissionRequest>();

    constructor(opts?: {
        mode?: PermissionMode;
        allowRules?: PermissionRule[];
        denyRules?: PermissionRule[];
        grants?: PermissionGrant[];
    }) {
        if (opts?.mode) this.mode = opts.mode;
        if (opts?.allowRules) this.allowRules = opts.allowRules;
        if (opts?.denyRules) this.denyRules = opts.denyRules;
        if (opts?.grants) this.grants = opts.grants;
    }

    // ── Core: Request Permission (from permission.go:70-95) ──────────────

    async request(req: PermissionRequest): Promise<boolean> {
        // Assign ID if not set
        if (!req.id) {
            req.id = `perm_${++this.requestIdCounter}_${Date.now()}`;
        }

        // 1. Check deny rules first (permission.go:75-80)
        if (this.isDenied(req.toolName, req.action, req.path)) {
            return false;
        }

        // 2. Check allow rules + grants + mode (permission.go:82-95)
        if (this.isAllowed(req.toolName, req.action, req.path)) {
            return true;
        }

        // 3. Check session-level auto-approve
        if (this.autoApprovedSessions.has(req.sessionId)) {
            return true;
        }

        // 4. Mode-based decisions
        switch (this.mode) {
            case "bypassPermissions":
                return true;
            case "plan":
                // Block all write/execute actions
                if (req.action !== "read") return false;
                return true;
            case "acceptEdits":
                // Auto-approve file edits, ask for bash
                if (req.toolName !== "bash_exec") return true;
                break;
            case "dontAsk":
                // Only auto-approve if in allow list (already checked above)
                return false;
            case "default":
                // Fall through to interactive prompt
                break;
        }

        // 5. Interactive: publish event and wait for grant/deny
        return this.waitForDecision(req);
    }

    // ── Interactive: Wait for User Decision (from permission.go:130-165) ──

    private waitForDecision(req: PermissionRequest): Promise<boolean> {
        return new Promise<boolean>((resolve) => {
            this.pendingRequests.set(req.id, { request: req, resolve });

            // Publish event so UI can show the permission prompt
            this.events.publish({ type: EventType.Created, data: req });

            // Timeout after 5 minutes — deny by default
            setTimeout(() => {
                if (this.pendingRequests.has(req.id)) {
                    this.pendingRequests.delete(req.id);
                    resolve(false);
                }
            }, 5 * 60 * 1000);
        });
    }

    // ── Grant/Deny (from permission.go:97-120) ──────────────────────────

    grant(requestId: string, persistent = false): void {
        const pending = this.pendingRequests.get(requestId);
        if (!pending) return;

        this.pendingRequests.delete(requestId);
        pending.resolve(true);

        // Add to persistent grants if requested (permission.go:105-115)
        if (persistent) {
            this.grants.push({
                toolName: pending.request.toolName,
                action: pending.request.action,
                pathPattern: pending.request.path,
                persistent: true,
                grantedAt: new Date().toISOString(),
            });
        }

        this.events.publish({ type: EventType.Updated, data: pending.request });
    }

    deny(requestId: string): void {
        const pending = this.pendingRequests.get(requestId);
        if (!pending) return;

        this.pendingRequests.delete(requestId);
        pending.resolve(false);
        this.events.publish({ type: EventType.Deleted, data: pending.request });
    }

    // ── Auto-Approve Session (from permission.go:122-130) ────────────────

    autoApproveSession(sessionId: string): void {
        this.autoApprovedSessions.add(sessionId);
    }

    // ── Rule Checking (from permission.go:132-175) ───────────────────────

    isAllowed(toolName: string, action: string, path?: string): boolean {
        // Safe read tools always allowed
        if (SAFE_READ_TOOLS.has(toolName) && action === "read") {
            return true;
        }

        // Check explicit allow rules
        for (const rule of this.allowRules) {
            if (matchGlob(rule.tool, toolName)) {
                if (!rule.specifier || (path && matchGlob(rule.specifier, path))) {
                    return true;
                }
            }
        }

        // Check grants (permission.go:145-165)
        for (const grant of this.grants) {
            if (matchGlob(grant.toolName, toolName) && matchGlob(grant.action, action)) {
                if (!grant.pathPattern || (path && matchGlob(grant.pathPattern, path))) {
                    return true;
                }
            }
        }

        return false;
    }

    isDenied(toolName: string, action: string, path?: string): boolean {
        for (const rule of this.denyRules) {
            if (matchGlob(rule.tool, toolName)) {
                if (!rule.specifier || (path && matchGlob(rule.specifier, path))) {
                    return true;
                }
            }
        }
        return false;
    }

    // ── Mode Management ──────────────────────────────────────────────────

    getMode(): PermissionMode {
        return this.mode;
    }

    setMode(mode: PermissionMode): void {
        this.mode = mode;
    }

    // ── Cleanup ──────────────────────────────────────────────────────────

    close(): void {
        // Deny all pending requests
        for (const [id, pending] of this.pendingRequests) {
            pending.resolve(false);
        }
        this.pendingRequests.clear();
        this.events.close();
    }
}
