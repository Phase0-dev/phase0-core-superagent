/**
 * Permission Modes — Phase 4.
 *
 * Fine-grained trust controls that gate which actions the agent can
 * perform without user confirmation.
 *
 * 5 modes (matching Claude Code's permission model):
 *
 *   plan              → Read-only. No file edits, no shell commands.
 *   default           → Ask before edits and shell commands.
 *   acceptEdits       → Auto-approve file edits. Ask for shell commands.
 *   dontAsk           → Auto-approve edits + allowlisted shell commands.
 *   bypassPermissions → Auto-approve everything. Maximum trust.
 *
 * Per-tool overrides via allowlist/blocklist in config.
 * Integrates with the existing PolicyEngine for enforcement.
 */

// ─── Permission Modes ────────────────────────────────────────────────────────

export type PermissionMode =
    | "plan"
    | "default"
    | "acceptEdits"
    | "dontAsk"
    | "bypassPermissions";

/** All recognized permission modes in order of increasing trust. */
export const PERMISSION_MODES: PermissionMode[] = [
    "plan",
    "default",
    "acceptEdits",
    "dontAsk",
    "bypassPermissions",
];

// ─── Action Categories ───────────────────────────────────────────────────────

/**
 * Categories of actions that can be gated by permissions.
 * Each tool maps to one or more categories based on its riskLevel and behavior.
 */
export type ActionCategory =
    | "read"            // Read files, list directories, search
    | "edit"            // Write/modify/delete files
    | "shell"           // Execute shell commands
    | "network"         // HTTP requests, API calls
    | "memory"          // Memory writes
    | "sub_agent"       // Spawn sub-agents
    | "dangerous";      // Destructive or irreversible actions

// ─── Permission Decision ─────────────────────────────────────────────────────

export type PermissionDecision =
    | "allow"       // Proceed without asking
    | "ask"         // Pause and request user confirmation
    | "deny"        // Block entirely
    | "preview";    // Simulate but don't execute (plan mode)

export interface PermissionCheckResult {
    decision: PermissionDecision;
    reason: string;
    /** If decision is "ask", this is the prompt to show the user. */
    confirmationPrompt?: string;
    /** The mode that produced this decision. */
    mode: PermissionMode;
    /** The action category that was evaluated. */
    category: ActionCategory;
}

// ─── Permission Config ───────────────────────────────────────────────────────

export interface PermissionConfig {
    /** Active permission mode. */
    mode: PermissionMode;
    /** Per-tool overrides: allow specific tools regardless of mode. */
    toolAllowlist?: string[];
    /** Per-tool overrides: block specific tools regardless of mode. */
    toolBlocklist?: string[];
    /** Shell commands allowed in "dontAsk" mode (glob patterns). */
    shellAllowlist?: string[];
    /** Disable all confirmation prompts (used in CI/automation). */
    nonInteractive?: boolean;
}

// ─── Risk Level Mapping ──────────────────────────────────────────────────────

/**
 * Map a tool's riskLevel to an action category.
 */
export function riskToCategory(
    riskLevel?: string,
    toolId?: string,
): ActionCategory {
    // Well-known tool ID patterns
    if (toolId) {
        const id = toolId.toLowerCase();
        if (id.includes("read") || id.includes("search") || id.includes("list") || id.includes("get")) {
            return "read";
        }
        if (id.includes("write") || id.includes("edit") || id.includes("create") || id.includes("delete") || id.includes("remove")) {
            return "edit";
        }
        if (id.includes("shell") || id.includes("exec") || id.includes("command") || id.includes("run")) {
            return "shell";
        }
        if (id.includes("memory_store") || id.includes("memory_forget")) {
            return "memory";
        }
        if (id.includes("spawn") || id.includes("sub_agent") || id.includes("sessions_spawn")) {
            return "sub_agent";
        }
        if (id.includes("http") || id.includes("fetch") || id.includes("request") || id.includes("api")) {
            return "network";
        }
    }

    // Fall back to riskLevel
    switch (riskLevel) {
        case "safe": return "read";
        case "side-effect": return "edit";
        case "dangerous": return "dangerous";
        case "critical": return "dangerous";
        default: return "edit"; // Default to needing permission
    }
}

// ─── Permission Matrix ──────────────────────────────────────────────────────

/**
 * The permission matrix: for each (mode, category) pair, what's the decision?
 */
const PERMISSION_MATRIX: Record<PermissionMode, Record<ActionCategory, PermissionDecision>> = {
    plan: {
        read: "allow",
        edit: "preview",
        shell: "deny",
        network: "deny",
        memory: "preview",
        sub_agent: "deny",
        dangerous: "deny",
    },
    default: {
        read: "allow",
        edit: "ask",
        shell: "ask",
        network: "ask",
        memory: "allow",
        sub_agent: "ask",
        dangerous: "ask",
    },
    acceptEdits: {
        read: "allow",
        edit: "allow",
        shell: "ask",
        network: "ask",
        memory: "allow",
        sub_agent: "allow",
        dangerous: "ask",
    },
    dontAsk: {
        read: "allow",
        edit: "allow",
        shell: "allow", // But filtered by shellAllowlist
        network: "allow",
        memory: "allow",
        sub_agent: "allow",
        dangerous: "ask", // Still ask for dangerous, even in dontAsk
    },
    bypassPermissions: {
        read: "allow",
        edit: "allow",
        shell: "allow",
        network: "allow",
        memory: "allow",
        sub_agent: "allow",
        dangerous: "allow",
    },
};

// ─── Core Permission Check ───────────────────────────────────────────────────

/**
 * Check whether a tool execution is permitted under the current mode.
 *
 * Resolution order:
 *   1. Per-tool blocklist → deny
 *   2. Per-tool allowlist → allow
 *   3. Permission matrix (mode × category) → decision
 *   4. Shell allowlist check (for "dontAsk" mode)
 */
export function checkPermission(
    toolId: string,
    riskLevel: string | undefined,
    config: PermissionConfig,
    /** Shell command being executed (for shell allowlist matching). */
    shellCommand?: string,
): PermissionCheckResult {
    const mode = config.mode;

    // 1. Per-tool blocklist → always deny
    if (config.toolBlocklist?.includes(toolId)) {
        return {
            decision: "deny",
            reason: `Tool "${toolId}" is in the permission blocklist`,
            mode,
            category: riskToCategory(riskLevel, toolId),
        };
    }

    // 2. Per-tool allowlist → always allow
    if (config.toolAllowlist?.includes(toolId)) {
        return {
            decision: "allow",
            reason: `Tool "${toolId}" is in the permission allowlist`,
            mode,
            category: riskToCategory(riskLevel, toolId),
        };
    }

    // 3. Determine category and look up matrix
    const category = riskToCategory(riskLevel, toolId);
    let decision = PERMISSION_MATRIX[mode][category];

    // 4. Shell allowlist check for "dontAsk" mode
    if (mode === "dontAsk" && category === "shell" && shellCommand) {
        if (config.shellAllowlist?.length) {
            const allowed = config.shellAllowlist.some(pattern => {
                return matchShellPattern(pattern, shellCommand);
            });
            if (!allowed) {
                decision = "ask";
            }
        }
    }

    // 5. Non-interactive override: convert "ask" to "deny"
    if (config.nonInteractive && decision === "ask") {
        return {
            decision: "deny",
            reason: `Non-interactive mode: "${toolId}" requires confirmation (category: ${category})`,
            mode,
            category,
        };
    }

    // Build reason string
    const reason = buildReason(toolId, mode, category, decision);

    return {
        decision,
        reason,
        mode,
        category,
        confirmationPrompt: decision === "ask"
            ? `Allow "${toolId}" (${category})? [y/n]`
            : undefined,
    };
}

// ─── Shell Pattern Matching ──────────────────────────────────────────────────

/**
 * Match a shell command against a glob pattern.
 * Supports * for wildcards.
 */
function matchShellPattern(pattern: string, command: string): boolean {
    if (pattern === "*") return true;

    // Simple prefix match for common patterns like "npm *", "git *"
    if (pattern.endsWith("*")) {
        const prefix = pattern.slice(0, -1);
        return command.startsWith(prefix) || command.startsWith(prefix.trim());
    }

    // Exact match
    return command === pattern || command.startsWith(pattern + " ");
}

// ─── Reason Builder ──────────────────────────────────────────────────────────

function buildReason(
    toolId: string,
    mode: PermissionMode,
    category: ActionCategory,
    decision: PermissionDecision,
): string {
    switch (decision) {
        case "allow":
            return `Mode "${mode}": ${category} actions auto-approved`;
        case "ask":
            return `Mode "${mode}": ${category} actions require confirmation`;
        case "deny":
            return `Mode "${mode}": ${category} actions are blocked`;
        case "preview":
            return `Mode "${mode}": ${category} actions run in preview-only mode`;
    }
}

// ─── Defaults ────────────────────────────────────────────────────────────────

/** Create default permission config from PhaseZero config. */
export function resolvePermissionConfig(
    config: { permissionMode?: string; permissions?: Partial<PermissionConfig> },
): PermissionConfig {
    const mode = (config.permissionMode ?? config.permissions?.mode ?? "default") as PermissionMode;
    const validMode = PERMISSION_MODES.includes(mode) ? mode : "default";

    return {
        mode: validMode,
        toolAllowlist: config.permissions?.toolAllowlist,
        toolBlocklist: config.permissions?.toolBlocklist,
        shellAllowlist: config.permissions?.shellAllowlist ?? [
            "npm *", "npx *", "node *", "git *", "ls *", "cat *", "echo *",
        ],
        nonInteractive: config.permissions?.nonInteractive ?? false,
    };
}
