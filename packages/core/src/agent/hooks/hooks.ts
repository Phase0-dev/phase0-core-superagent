/**
 * Hooks Lifecycle System — Phase 3.
 *
 * Deterministic lifecycle hooks that fire at well-defined points in the
 * agent execution pipeline. Hooks run OUTSIDE the LLM — they are
 * user-defined shell commands or scripts that execute on specific events.
 *
 * Hook events:
 *   SessionStart   — Before first LLM call in a session
 *   PreToolUse     — Before a tool executes (can block or modify)
 *   PostToolUse    — After a tool completes (can inspect results)
 *   Stop           — When the agent decides to stop
 *   SessionEnd     — After the session completes
 *
 * Hooks are defined in .phasezero/hooks.json or HOOKS.md and can:
 *   - Run shell commands
 *   - Inject environment variables
 *   - Block tool calls based on patterns
 *   - Modify tool inputs before execution
 *   - Log or audit tool results
 *
 * Each hook has a pattern matcher (glob or regex on tool ID) and a timeout.
 */

import { randomUUID } from "node:crypto";

// ─── Hook Event Types ────────────────────────────────────────────────────────

export type HookEvent =
    | "SessionStart"
    | "PreToolUse"
    | "PostToolUse"
    | "Stop"
    | "SessionEnd";

/** All recognized hook events. */
export const ALL_HOOK_EVENTS: HookEvent[] = [
    "SessionStart",
    "PreToolUse",
    "PostToolUse",
    "Stop",
    "SessionEnd",
];

// ─── Hook Definition ─────────────────────────────────────────────────────────

export interface HookDefinition {
    /** Unique hook identifier. */
    id: string;
    /** Human-readable name. */
    name?: string;
    /** The event that triggers this hook. */
    event: HookEvent;
    /** Shell command to execute. Use {{tool_id}}, {{tool_input}}, {{tool_output}} placeholders. */
    command: string;
    /**
     * Pattern to match against tool ID (for PreToolUse/PostToolUse).
     * Supports glob patterns: "*" matches all, "file_*" matches file_read, file_write, etc.
     * Ignored for SessionStart/SessionEnd/Stop events.
     */
    toolPattern?: string;
    /** Maximum execution time in milliseconds (default: 10000). */
    timeoutMs?: number;
    /** If true, a non-zero exit code blocks the tool call (PreToolUse only). */
    blocking?: boolean;
    /** Working directory for the command (defaults to project root). */
    cwd?: string;
    /** Extra environment variables to inject. */
    env?: Record<string, string>;
    /** If true, this hook is disabled. */
    disabled?: boolean;
    /** Priority order (lower runs first, default: 100). */
    priority?: number;
}

// ─── Hook Execution Result ───────────────────────────────────────────────────

export interface HookResult {
    /** Hook that was executed. */
    hookId: string;
    /** Event type. */
    event: HookEvent;
    /** Whether the hook completed successfully. */
    ok: boolean;
    /** Exit code of the command. */
    exitCode?: number;
    /** Stdout from the command. */
    stdout?: string;
    /** Stderr from the command. */
    stderr?: string;
    /** Error message if the hook failed. */
    error?: string;
    /** Duration in milliseconds. */
    durationMs: number;
    /** Whether this hook blocked a tool call. */
    blocked?: boolean;
    /** Modified tool input (if hook modifies it). */
    modifiedInput?: Record<string, unknown>;
}

// ─── Hook Context (data passed to hooks) ─────────────────────────────────────

export interface HookContext {
    /** The event being fired. */
    event: HookEvent;
    /** Project root path. */
    projectRoot: string;
    /** Current session ID. */
    sessionId?: string;
    /** Tool ID (for PreToolUse/PostToolUse). */
    toolId?: string;
    /** Tool input (for PreToolUse). */
    toolInput?: Record<string, unknown>;
    /** Tool output (for PostToolUse). */
    toolOutput?: string;
    /** Tool error (for PostToolUse). */
    toolError?: string;
    /** Agent's final output (for Stop/SessionEnd). */
    agentOutput?: string;
    /** Step index in the loop. */
    stepIndex?: number;
}

// ─── Pattern Matching ────────────────────────────────────────────────────────

/**
 * Check if a hook should fire for a given tool ID.
 * Supports glob-style patterns with * and ?.
 */
export function matchesToolPattern(pattern: string | undefined, toolId: string): boolean {
    if (!pattern || pattern === "*") return true;

    // Convert glob to regex
    const regexStr = pattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")  // Escape regex chars except * and ?
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".");

    const regex = new RegExp(`^${regexStr}$`, "i");
    return regex.test(toolId);
}

/**
 * Filter hooks for a specific event and optional tool ID.
 * Returns hooks sorted by priority (lower first).
 */
export function getHooksForEvent(
    hooks: HookDefinition[],
    event: HookEvent,
    toolId?: string,
): HookDefinition[] {
    return hooks
        .filter(h => !h.disabled)
        .filter(h => h.event === event)
        .filter(h => {
            // For tool-specific events, check pattern
            if ((event === "PreToolUse" || event === "PostToolUse") && toolId) {
                return matchesToolPattern(h.toolPattern, toolId);
            }
            return true;
        })
        .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
}

// ─── Template Expansion ──────────────────────────────────────────────────────

/**
 * Expand template placeholders in a hook command.
 * Supported: {{tool_id}}, {{tool_input}}, {{tool_output}}, {{session_id}}, {{step_index}}
 */
export function expandCommand(command: string, ctx: HookContext): string {
    let expanded = command;
    expanded = expanded.replace(/\{\{tool_id\}\}/g, ctx.toolId ?? "");
    expanded = expanded.replace(/\{\{session_id\}\}/g, ctx.sessionId ?? "");
    expanded = expanded.replace(/\{\{step_index\}\}/g, String(ctx.stepIndex ?? 0));
    expanded = expanded.replace(
        /\{\{tool_input\}\}/g,
        ctx.toolInput ? JSON.stringify(ctx.toolInput) : "",
    );
    expanded = expanded.replace(/\{\{tool_output\}\}/g, ctx.toolOutput ?? "");
    expanded = expanded.replace(/\{\{agent_output\}\}/g, ctx.agentOutput ?? "");
    return expanded;
}

// ─── Hook Defaults ───────────────────────────────────────────────────────────

/** Default timeout for hook execution. */
export const DEFAULT_HOOK_TIMEOUT_MS = 10_000;

/** Maximum stdout/stderr capture per hook. */
export const MAX_HOOK_OUTPUT_CHARS = 4096;

/** Create a hook definition with defaults applied. */
export function createHook(partial: Partial<HookDefinition> & Pick<HookDefinition, "event" | "command">): HookDefinition {
    return {
        id: partial.id ?? `hook-${randomUUID().slice(0, 8)}`,
        name: partial.name,
        event: partial.event,
        command: partial.command,
        toolPattern: partial.toolPattern,
        timeoutMs: partial.timeoutMs ?? DEFAULT_HOOK_TIMEOUT_MS,
        blocking: partial.blocking ?? false,
        cwd: partial.cwd,
        env: partial.env,
        disabled: partial.disabled ?? false,
        priority: partial.priority ?? 100,
    };
}
