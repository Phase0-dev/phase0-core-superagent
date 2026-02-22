/**
 * Permission Service Types — Ported from Crush's internal/permission/permission.go (L1-50)
 *
 * Defines the permission contract:
 *   - PermissionRequest struct (from CreatePermissionRequest in permission.go:16-31)
 *   - PermissionGrant for persistent allowlist entries
 *   - PermissionService interface (the contract other modules depend on)
 */

// ─── Permission Modes (from claude_code_architecture.md §4.3) ────────────────

export type PermissionMode =
    | "default"              // Ask for everything except safe reads
    | "acceptEdits"          // Auto-approve file edits, ask for bash
    | "plan"                 // Read-only mode (block all write tools)
    | "dontAsk"              // Auto-approve if on allow list
    | "bypassPermissions";   // Auto-approve everything (YOLO)

// ─── Permission Request (from permission.go:16-31) ──────────────────────────

export interface PermissionRequest {
    /** Unique ID for this request (used for grant/deny responses). */
    id: string;
    /** Session ID the request belongs to. */
    sessionId: string;
    /** File/directory path this action affects, if applicable. */
    path?: string;
    /** Tool call ID from the LLM response. */
    toolCallId: string;
    /** Name of the tool requesting permission (e.g., "bash_exec", "file_write"). */
    toolName: string;
    /** Action category (e.g., "execute", "write", "read", "delete"). */
    action: string;
    /** Human-readable description of what the tool wants to do. */
    description: string;
    /** The raw parameters passed to the tool. */
    params?: Record<string, unknown>;
}

// ─── Permission Grant (from permission.go:50-65) ────────────────────────────

export interface PermissionGrant {
    /** Tool name pattern (supports globs, e.g., "bash_exec"). */
    toolName: string;
    /** Action pattern (e.g., "execute", "*"). */
    action: string;
    /** Path pattern (supports globs, e.g., "/src/**"). */
    pathPattern?: string;
    /** Whether this grant is persistent across session restarts. */
    persistent: boolean;
    /** When this grant was created. */
    grantedAt: string;
}

// ─── Allow/Deny Rules (from permission.go:33-48) ────────────────────────────

export interface PermissionRule {
    /** Tool name to match (supports globs). */
    tool: string;
    /** Optional specifier/argument pattern (supports globs). */
    specifier?: string;
}

// ─── Permission Service Interface (from permission.go Service interface) ─────

export interface PermissionService {
    /**
     * Request permission for a tool action.
     * Returns true if granted, false if denied.
     * May block while waiting for user response (interactive mode).
     *
     * From permission.go:70-95
     */
    request(req: PermissionRequest): Promise<boolean>;

    /**
     * Grant a pending permission request.
     * From permission.go:97-110
     */
    grant(requestId: string, persistent?: boolean): void;

    /**
     * Deny a pending permission request.
     * From permission.go:112-120
     */
    deny(requestId: string): void;

    /**
     * Auto-approve all requests for this session.
     * From permission.go:122-130
     */
    autoApproveSession(sessionId: string): void;

    /**
     * Check if an action is allowed by the current rules (without prompting).
     * Returns true if explicitly allowed, false if needs prompt.
     * From permission.go:132-155
     */
    isAllowed(toolName: string, action: string, path?: string): boolean;

    /**
     * Check if an action is explicitly denied.
     * From permission.go:157-175
     */
    isDenied(toolName: string, action: string, path?: string): boolean;

    /**
     * Get current permission mode.
     */
    getMode(): PermissionMode;

    /**
     * Set permission mode.
     */
    setMode(mode: PermissionMode): void;
}
