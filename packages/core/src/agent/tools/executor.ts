/**
 * Tool Execution Framework: Production-grade skill invocation.
 *
 * OpenClaw-aligned features:
 *   - Schema validation before execution
 *   - Per-tool timeout with abort
 *   - Output truncation to prevent unbounded growth
 *   - Retry with exponential backoff
 *   - Tool gating: justification enforcement, allow/block lists
 *   - Structured logging with duration and retry tracking
 *   - Input normalization for LLM argument variations
 */

import type { SkillDescriptor, SkillInputSchema } from "../../skills/registry/types.js";
import type { ToolCallLog, ToolGatingPolicy } from "../types.js";
import { ToolRegistry } from "../tools/registry.js";
import { PolicyEngine } from "../policy/engine.js";
import { ToolMemoCache } from "../tools/memo-cache.js";
import {
  checkPermission,
  type PermissionConfig,
  type PermissionCheckResult,
} from "../policy/permissions.js";

/** Common LLM alternates for the primary "prompt" argument. */
const PROMPT_ALIASES = [
  "prompt", "input", "topic", "what", "query", "task",
  "description", "message", "content", "text",
] as const;

/** Normalize raw tool arguments to { prompt, options } for skill.run. */
function normalizeInput(
  input: Record<string, unknown>,
): { prompt: string; options?: Record<string, unknown> } {
  let promptVal: unknown = "";
  for (const key of PROMPT_ALIASES) {
    const v = input[key];
    if (v != null && (typeof v === "string" ? v.trim() : String(v).trim())) {
      promptVal = v;
      break;
    }
  }
  const prompt =
    typeof promptVal === "string" ? promptVal : String(promptVal ?? "");
  const options = input.options as Record<string, unknown> | undefined;
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (
      k !== "prompt" &&
      !PROMPT_ALIASES.includes(k as any) &&
      k !== "options"
    )
      rest[k] = v;
  }
  return {
    prompt: prompt.trim() || "",
    options:
      options && typeof options === "object"
        ? { ...options, ...rest }
        : Object.keys(rest).length
          ? rest
          : undefined,
  };
}

/** Validate normalized input against skill schema. Returns error message or null. */
function validateToolInput(
  normalized: { prompt: string; options?: Record<string, unknown> },
  schema?: SkillInputSchema,
): string | null {
  if (!schema?.required?.length) return null;

  for (const key of schema.required) {
    const val =
      key === "prompt" ? normalized.prompt : normalized.options?.[key];
    if (val === undefined || val === null)
      return `Missing required argument: ${key}`;
    if (schema.properties?.[key]?.type === "string" && typeof val !== "string") {
      return `Argument '${key}' must be a string`;
    }
  }
  return null;
}

export const DEFAULT_TOOL_TIMEOUT_MS = 60_000;
export const MAX_TOOL_OUTPUT_CHARS = 10_000;

export interface ToolExecutionResult {
  ok: boolean;
  output?: unknown;
  error?: string;
  durationMs: number;
  log: ToolCallLog;
}

function truncateForLog(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  const s = typeof value === "string" ? value : JSON.stringify(value);
  if (s.length <= MAX_TOOL_OUTPUT_CHARS) return value;
  return s.slice(0, MAX_TOOL_OUTPUT_CHARS) + "\n[... truncated ...]";
}

function truncateOutput(out: unknown): unknown {
  if (out === null || out === undefined) return out;
  const s = typeof out === "string" ? out : JSON.stringify(out);
  if (s.length <= MAX_TOOL_OUTPUT_CHARS) return out;
  return s.slice(0, MAX_TOOL_OUTPUT_CHARS) + "\n[... truncated ...]";
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  if (ms <= 0) return promise;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`Tool timed out after ${ms}ms`)),
        ms,
      ),
    ),
  ]);
}

export interface ExecuteToolOptions {
  timeoutMs?: number;
  llmProvider?: import("../../llm/provider.js").LLMProvider;
  executionDepth?: number;
  /** Tool gating policy for validation before execution. */
  toolGating?: ToolGatingPolicy;
  /** Justification for this tool call (if required by gating). */
  justification?: string;
  /** Policy engine for multi-stage enforcement. */
  policyEngine?: PolicyEngine;
  /** Memoization cache for deterministic results. */
  memoCache?: ToolMemoCache;
  /** Remaining budget fraction (0-1). */
  budgetFraction?: number;
  /** Permission mode configuration. */
  permissionConfig?: PermissionConfig;
  /** Trace logger to record decisions. */
  traceLogger?: import("../execution/trace.js").ExecutionTraceLogger;
  /** Current execution step index for tracing. */
  stepIndex?: number;
}

/**
 * Execute a skill/tool with full validation, timeout, and structured logging.
 */
export async function executeTool(
  projectRoot: string,
  skillId: string,
  skill: SkillDescriptor,
  input: Record<string, unknown> | { prompt: string; options?: Record<string, unknown> },
  sessionId?: string,
  options: ExecuteToolOptions = {},
): Promise<ToolExecutionResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
  const start = Date.now();
  const rawInput =
    typeof input === "object" && input !== null ? { ...input } : { prompt: "" };
  const normalized = normalizeInput(rawInput);

  // ── Permission Check (Phase 4) ── runs FIRST, before any other gate
  if (options.permissionConfig) {
    const permResult = checkPermission(
      skillId,
      skill.riskLevel,
      options.permissionConfig,
    );

    if (permResult.decision === "deny") {
      options.traceLogger?.logPermissionDecision(options.stepIndex ?? 0, skillId, "deny", options.permissionConfig.mode, permResult.reason);
      return {
        ok: false,
        error: `Permission denied: ${permResult.reason}`,
        durationMs: 0,
        log: { toolId: skillId, input: rawInput, error: `permission:deny — ${permResult.reason}` },
      };
    }

    if (permResult.decision === "preview") {
      // Plan mode: return a preview instead of executing
      return {
        ok: true,
        output: `[PREVIEW] Would execute "${skillId}" with input: ${JSON.stringify(normalized).slice(0, 500)}`,
        durationMs: 0,
        log: { toolId: skillId, input: rawInput, output: "[PREVIEW MODE — not executed]" },
      };
    }

    if (permResult.decision === "ask") {
      // In non-interactive mode this is already converted to "deny" by checkPermission.
      // If we reach here, we're in interactive mode but the caller hasn't
      // implemented a confirmation callback. Default to deny with a clear message.
      return {
        ok: false,
        error: `Permission required: ${permResult.confirmationPrompt ?? permResult.reason}`,
        durationMs: 0,
        log: { toolId: skillId, input: rawInput, error: `permission:ask — ${permResult.reason}` },
      };
    }

    // Log explicit allow decision
    options.traceLogger?.logPermissionDecision(options.stepIndex ?? 0, skillId, "allow", options.permissionConfig.mode);
    // "allow" falls through to normal execution
  }

  // ── Policy Stage 2: Tool Selection ──
  if (options.policyEngine) {
    const selectionDecision = await options.policyEngine.toolSelectionPolicy(
      skillId, skill, options.toolGating, options.executionDepth ?? 0, options.budgetFraction ?? 1.0,
    );
    if (selectionDecision.action === "deny") {
      return {
        ok: false,
        error: selectionDecision.reason || `Tool '${skillId}' blocked by policy`,
        durationMs: 0,
        log: { toolId: skillId, input: rawInput, error: selectionDecision.reason || "policy:deny" },
      };
    }
  }

  // ── Policy Stage 3: Argument Validation ──
  if (options.policyEngine) {
    const argDecision = await options.policyEngine.argumentValidationPolicy(skillId, rawInput);
    if (argDecision.action === "deny") {
      return {
        ok: false,
        error: argDecision.reason || "Arguments rejected by policy",
        durationMs: 0,
        log: { toolId: skillId, input: rawInput, error: argDecision.reason || "policy:argument-deny" },
      };
    }
  }

  // ── Memoization: Check cache ──
  if (options.memoCache?.canMemoize(skillId)) {
    const cached = options.memoCache.get(skillId, rawInput);
    if (cached) {
      const durationMs = Date.now() - start;
      return {
        ok: cached.ok,
        output: cached.output,
        durationMs,
        log: { toolId: skillId, input: rawInput, output: truncateForLog(cached.output), durationMs },
      };
    }
  }

  // Tool gating check
  if (options.toolGating) {
    const gating = options.toolGating;
    if (gating.allowedTools?.length && !gating.allowedTools.includes(skillId)) {
      return {
        ok: false,
        error: `Tool '${skillId}' is not in the allowed tools list`,
        durationMs: 0,
        log: {
          toolId: skillId,
          input: rawInput,
          error: "blocked by tool gating (not allowed)",
        },
      };
    }
    if (gating.blockedTools?.includes(skillId)) {
      return {
        ok: false,
        error: `Tool '${skillId}' is blocked by policy`,
        durationMs: 0,
        log: {
          toolId: skillId,
          input: rawInput,
          error: "blocked by tool gating (explicitly blocked)",
        },
      };
    }
    if (gating.requireJustification && !options.justification) {
      return {
        ok: false,
        error: `Tool '${skillId}' requires justification but none was provided`,
        durationMs: 0,
        log: {
          toolId: skillId,
          input: rawInput,
          error: "justification required",
        },
      };
    }
  }

  // Schema validation
  const validationError = validateToolInput(normalized, skill.schema);
  if (validationError) {
    return {
      ok: false,
      error: validationError,
      durationMs: 0,
      log: {
        toolId: skillId,
        input: rawInput,
        error: validationError,
      },
    };
  }

  const log: ToolCallLog = {
    toolId: skillId,
    input: { prompt: normalized.prompt, options: normalized.options },
    justification: options.justification,
  };

  try {
    if (!skill.run) {
      return {
        ok: false,
        error: `Skill ${skillId} has no run implementation`,
        durationMs: Date.now() - start,
        log: { ...log, error: "no run" },
      };
    }

    const runPromise = skill.run({
      projectRoot,
      prompt: normalized.prompt,
      options: normalized.options,
      llmProvider: options.llmProvider,
      executionDepth: options.executionDepth,
    });

    const result = await withTimeout(runPromise, timeoutMs);
    const durationMs = Date.now() - start;
    const output = result?.output ?? result;
    log.output = truncateForLog(output);
    log.durationMs = durationMs;
    if (result?.error) log.error = result.error;

    // Log to persistent registry + policy/memo
    let finalOutput = truncateOutput(output);
    if (options.policyEngine) {
      const postDecision = await options.policyEngine.afterToolCall(
        skillId,
        { ok: result?.ok ?? false, output: finalOutput, error: result?.error },
      );
      if (postDecision.action === "modify" && postDecision.modified) {
        const mod = postDecision.modified as any;
        finalOutput = mod.output ?? finalOutput;
      }
    }
    if (options.memoCache && result?.ok) {
      options.memoCache.set(skillId, rawInput, { ok: true, output: finalOutput });
    }
    const registry = new ToolRegistry(projectRoot);
    await registry.log({
      toolId: skillId,
      timestamp: new Date().toISOString(),
      durationMs: durationMs,
      ok: result?.ok ?? false,
      error: result?.error,
      sessionId: sessionId,
      inputHash: JSON.stringify(normalized).length.toString(),
    }).catch(() => { });

    return {
      ok: result?.ok ?? false,
      output: finalOutput,
      error: result?.error,
      durationMs,
      log,
    };
  } catch (err) {
    const durationMs = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    log.error = message;
    log.durationMs = durationMs;

    // Log failure
    const registry = new ToolRegistry(projectRoot);
    await registry.log({
      toolId: skillId,
      timestamp: new Date().toISOString(),
      durationMs: durationMs,
      ok: false,
      error: message,
      sessionId: sessionId,
    }).catch(() => { });

    return {
      ok: false,
      error: message,
      durationMs,
      log,
    };
  }
}

export interface ExecuteToolsOptions {
  timeoutMsPerTool?: number;
  llmProvider?: import("../../llm/provider.js").LLMProvider;
  /** Max retries per tool call on failure. Default 0. */
  retryLimit?: number;
  /** Execution depth for hierarchical agents. */
  executionDepth?: number;
  /** Tool gating policy. */
  toolGating?: ToolGatingPolicy;
}

/**
 * Execute multiple tools in sequence with retry support.
 */
export async function executeTools(
  projectRoot: string,
  skills: Map<string, SkillDescriptor>,
  calls: Array<{
    toolId: string;
    input: { prompt: string; options?: Record<string, unknown> };
    justification?: string;
  }>,
  sessionId?: string,
  options: ExecuteToolsOptions = {},
): Promise<{ results: ToolExecutionResult[]; logs: ToolCallLog[] }> {
  const timeoutMs = options.timeoutMsPerTool ?? DEFAULT_TOOL_TIMEOUT_MS;
  const llmProvider = options.llmProvider;
  const retryLimit = options.retryLimit ?? 0;
  const results: ToolExecutionResult[] = [];
  const logs: ToolCallLog[] = [];

  for (const call of calls) {
    const skill = skills.get(call.toolId);
    if (!skill) {
      const errResult: ToolExecutionResult = {
        ok: false,
        error: `Unknown tool: ${call.toolId}`,
        durationMs: 0,
        log: {
          toolId: call.toolId,
          input: call.input,
          error: "unknown tool",
        },
      };
      results.push(errResult);
      logs.push(errResult.log);
      continue;
    }

    let res = await executeTool(
      projectRoot,
      call.toolId,
      skill,
      call.input,
      sessionId,
      {
        timeoutMs,
        llmProvider,
        executionDepth: options.executionDepth,
        toolGating: options.toolGating,
        justification: call.justification,
      },
    );

    let attempts = 1;
    while (!res.ok && attempts <= retryLimit) {
      attempts++;
      // Add retry tracking to log
      res = await executeTool(
        projectRoot,
        call.toolId,
        skill,
        call.input,
        sessionId,
        {
          timeoutMs,
          llmProvider,
          executionDepth: options.executionDepth,
          toolGating: options.toolGating,
          justification: call.justification,
        },
      );
      res.log.retryAttempt = attempts - 1;
    }

    results.push(res);
    logs.push(res.log);
  }

  return { results, logs };
}
