/**
 * Hooks Runner — Phase 3.
 *
 * Executes hook commands in child processes with:
 *   - Timeout enforcement (kills on exceed)
 *   - Output capture (stdout/stderr, capped)
 *   - Template variable expansion
 *   - Blocking support (PreToolUse hooks can veto tool calls)
 *   - Environment variable injection
 *   - Ordered execution by priority
 */

import { exec, type ChildProcess } from "node:child_process";
import path from "node:path";
import fs from "node:fs/promises";
import type {
    HookDefinition,
    HookResult,
    HookContext,
    HookEvent,
} from "./hooks.js";
import {
    getHooksForEvent,
    expandCommand,
    DEFAULT_HOOK_TIMEOUT_MS,
    MAX_HOOK_OUTPUT_CHARS,
} from "./hooks.js";
import { resolveStateDir } from "../../config/paths.js";

// ─── Hook Loading ────────────────────────────────────────────────────────────

/**
 * Load hook definitions from .phasezero/hooks.json.
 * Returns empty array if file doesn't exist.
 */
export async function loadHooks(projectRoot: string): Promise<HookDefinition[]> {
    const globalPath = path.join(resolveStateDir(), "hooks.json");
    const localPath = path.join(projectRoot, ".phasezero", "hooks.json");

    let globalHooks: HookDefinition[] = [];
    try {
        const raw = await fs.readFile(globalPath, "utf-8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.hooks)) {
            globalHooks = parsed.hooks.filter(isValidHook);
        }
    } catch {
        // ignore
    }

    let localHooks: HookDefinition[] = [];
    try {
        if (globalPath !== localPath) {
            const raw = await fs.readFile(localPath, "utf-8");
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.hooks)) {
                localHooks = parsed.hooks.filter(isValidHook);
            }
        }
    } catch {
        // ignore
    }

    return [...globalHooks, ...localHooks];
}

/**
 * Validate a hook definition has minimum required fields.
 */
function isValidHook(hook: unknown): hook is HookDefinition {
    if (typeof hook !== "object" || hook === null) return false;
    const h = hook as Record<string, unknown>;
    return (
        typeof h.event === "string" &&
        typeof h.command === "string" &&
        h.command.length > 0
    );
}

// ─── Hook Execution ──────────────────────────────────────────────────────────

/**
 * Run all hooks for a given event. Returns results in execution order.
 *
 * For PreToolUse:
 *   - If any blocking hook returns non-zero, the tool call is vetoed
 *   - Results include `blocked: true` for blocking hooks
 *
 * For other events:
 *   - All hooks run in order, failures are non-fatal
 */
export async function runHooks(
    hooks: HookDefinition[],
    ctx: HookContext,
): Promise<HookResult[]> {
    const applicable = getHooksForEvent(hooks, ctx.event, ctx.toolId);
    if (applicable.length === 0) return [];

    const results: HookResult[] = [];

    for (const hook of applicable) {
        const result = await executeHook(hook, ctx);
        results.push(result);

        // For PreToolUse blocking hooks: stop on first block
        if (
            ctx.event === "PreToolUse" &&
            hook.blocking &&
            result.exitCode !== 0
        ) {
            result.blocked = true;
            break; // Don't run remaining hooks
        }
    }

    return results;
}

/**
 * Execute a single hook command in a child process.
 */
async function executeHook(
    hook: HookDefinition,
    ctx: HookContext,
): Promise<HookResult> {
    const startMs = Date.now();
    const timeout = hook.timeoutMs ?? DEFAULT_HOOK_TIMEOUT_MS;

    try {
        const command = expandCommand(hook.command, ctx);
        const cwd = hook.cwd
            ? path.resolve(ctx.projectRoot, hook.cwd)
            : ctx.projectRoot;

        const env: Record<string, string> = {
            ...process.env as Record<string, string>,
            PHASEZERO_HOOK_EVENT: ctx.event,
            PHASEZERO_SESSION_ID: ctx.sessionId ?? "",
            PHASEZERO_PROJECT_ROOT: ctx.projectRoot,
            ...(ctx.toolId ? { PHASEZERO_TOOL_ID: ctx.toolId } : {}),
            ...(ctx.stepIndex !== undefined
                ? { PHASEZERO_STEP_INDEX: String(ctx.stepIndex) }
                : {}),
            ...(hook.env ?? {}),
        };

        const { stdout, stderr, exitCode } = await execWithTimeout(
            command,
            cwd,
            env,
            timeout,
        );

        return {
            hookId: hook.id,
            event: ctx.event,
            ok: exitCode === 0,
            exitCode,
            stdout: stdout.slice(0, MAX_HOOK_OUTPUT_CHARS),
            stderr: stderr.slice(0, MAX_HOOK_OUTPUT_CHARS),
            durationMs: Date.now() - startMs,
        };
    } catch (err) {
        return {
            hookId: hook.id,
            event: ctx.event,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            durationMs: Date.now() - startMs,
        };
    }
}

/**
 * Execute a command with a timeout. Kills the process on timeout.
 */
function execWithTimeout(
    command: string,
    cwd: string,
    env: Record<string, string>,
    timeoutMs: number,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    return new Promise((resolve) => {
        let stdout = "";
        let stderr = "";
        let resolved = false;

        const child: ChildProcess = exec(command, {
            cwd,
            env,
            timeout: timeoutMs,
            maxBuffer: MAX_HOOK_OUTPUT_CHARS * 2,
        });

        child.stdout?.on("data", (data: string) => {
            stdout += data;
        });
        child.stderr?.on("data", (data: string) => {
            stderr += data;
        });

        child.on("close", (code) => {
            if (!resolved) {
                resolved = true;
                resolve({ stdout, stderr, exitCode: code ?? 1 });
            }
        });

        child.on("error", (err) => {
            if (!resolved) {
                resolved = true;
                resolve({ stdout, stderr: err.message, exitCode: 1 });
            }
        });

        // Safety timeout (in case Node's exec timeout doesn't kill cleanly)
        setTimeout(() => {
            if (!resolved) {
                resolved = true;
                try {
                    child.kill("SIGKILL");
                } catch {
                    // Process may have already exited
                }
                resolve({
                    stdout,
                    stderr: stderr + "\n[Hook killed: timeout exceeded]",
                    exitCode: 124, // Standard timeout exit code
                });
            }
        }, timeoutMs + 1000);
    });
}

// ─── Convenience: Check if any PreToolUse hook blocks ────────────────────────

/**
 * Check if any PreToolUse blocking hook vetoes a tool call.
 * Returns the blocking result if vetoed, or null if allowed.
 */
export async function checkPreToolHooks(
    hooks: HookDefinition[],
    ctx: HookContext,
): Promise<{ blocked: boolean; reason?: string; results: HookResult[] }> {
    const results = await runHooks(hooks, ctx);
    const blockingResult = results.find(r => r.blocked);

    if (blockingResult) {
        return {
            blocked: true,
            reason: blockingResult.stderr?.trim() || blockingResult.stdout?.trim() || "Blocked by hook",
            results,
        };
    }

    return { blocked: false, results };
}
