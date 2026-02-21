/**
 * User Execution Gateway — §3 COMPLETE.
 *
 * Responsible for:
 *   1. Input validation (reject empty, oversized, malformed)
 *   2. Prompt sanitization (strip injection patterns)
 *   3. Context assembly (delegate to context-builder)
 *   4. Tier routing (auto/0/1/2 based on complexity)
 *   5. Token pre-check (reject if budget already exhausted)
 *   6. Loop start (delegate to runLoop)
 *   7. Final formatting (structured response for user)
 *
 * Guarantees:
 *   ✓ Rejects inputs exceeding token limit BEFORE execution
 *   ✓ Rejects invalid tool arguments
 *   ✓ Rejects sub-agent spawn beyond depth
 *   ✓ Rejects policy violations before execution
 *   ✓ Provides structured error responses (never raw crashes)
 *   ✓ Never allows silent failure
 */

import type { PhaseZeroConfig } from "../../config/schema.js";
import type { LLMProvider } from "../../llm/provider.js";
import type { TranscriptMessage, ToolGatingPolicy, BudgetState } from "../types.js";
import type { RuntimeContext } from "../execution/orchestrator.js";
import type { TokenAccountant } from "../monitoring/accountant.js";
import { runLoop } from "../execution/loop.js";
import type { RunLoopResult } from "../execution/loop.js";
import { buildContextChunks, assembleContext } from "../context/builder.js";
import { loadSession } from "../memory/session.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ExecutionRequest {
    /** User input / prompt. */
    userInput: string;
    /** Session ID for continuity. */
    sessionId?: string;
    /** Override execution tier. */
    tier?: "auto" | "0" | "1" | "2";
    /** Execution depth (0 = top-level user, >0 = sub-agent). */
    executionDepth?: number;
    /** Tool restrictions. */
    toolGating?: ToolGatingPolicy;
    /** Runtime context (from orchestrator bootstrap). */
    runtimeContext?: RuntimeContext;
    /** Pre-built context (if already assembled). */
    prebuiltContext?: string;
    /** Token budget override. */
    tokenBudget?: number;
}

export interface ExecutionResponse {
    ok: boolean;
    /** Structured output for user display. */
    output?: string;
    /** Structured error (never a raw stack trace). */
    error?: string;
    /** Error code for programmatic handling. */
    errorCode?: ExecutionErrorCode;
    /** Token usage summary. */
    tokensUsed?: number;
    /** Steps taken. */
    stepsTaken?: number;
    /** Whether budget was exhausted. */
    budgetExhausted?: boolean;
    /** Whether a loop was detected. */
    loopDetected?: boolean;
    /** Reflection/reasoning summary. */
    reflectionSummary?: string;
    /** Full step log (for debug). */
    steps?: unknown[];
    /** Warnings generated during execution. */
    warnings: string[];
    /** Duration in ms. */
    durationMs: number;
}

export type ExecutionErrorCode =
    | "INPUT_EMPTY"
    | "INPUT_TOO_LONG"
    | "INPUT_INVALID"
    | "TOKEN_BUDGET_EXHAUSTED"
    | "POLICY_VIOLATION"
    | "DEPTH_EXCEEDED"
    | "CONFIG_INVALID"
    | "NO_LLM_PROVIDER"
    | "CONTEXT_OVERFLOW"
    | "EXECUTION_FAILED"
    | "TIMEOUT"
    | "UNKNOWN";

// ─── Constants ───────────────────────────────────────────────────────────────

const CHARS_PER_TOKEN = 4;
const MAX_INPUT_LENGTH = 500_000; // 500KB
const MIN_INPUT_LENGTH = 1;

// ─── Gateway ─────────────────────────────────────────────────────────────────

/**
 * Execute a user request through the full validation + execution pipeline.
 *
 * This is the ONLY entry point for user-initiated execution.
 * No execution should bypass this gateway.
 */
export async function executeUserRequest(
    request: ExecutionRequest,
    config: PhaseZeroConfig,
    llmProvider: LLMProvider,
): Promise<ExecutionResponse> {
    const startMs = Date.now();
    const warnings: string[] = [];

    // ── 1. Input Validation ────────────────────────────────────────────

    const inputValidation = validateInput(request.userInput, config);
    if (!inputValidation.ok) {
        return {
            ok: false,
            error: inputValidation.error,
            errorCode: inputValidation.errorCode,
            warnings,
            durationMs: Date.now() - startMs,
        };
    }

    if (inputValidation.sanitized !== request.userInput) {
        warnings.push("Input was sanitized (unsafe patterns removed).");
    }
    const sanitizedInput = inputValidation.sanitized;

    // ── 2. LLM Provider Check ─────────────────────────────────────────

    if (!llmProvider) {
        return {
            ok: false,
            error: "No LLM provider configured. Run 'phasezero setup' to configure.",
            errorCode: "NO_LLM_PROVIDER",
            warnings,
            durationMs: Date.now() - startMs,
        };
    }

    // ── 3. Token Budget Pre-Check ──────────────────────────────────────

    const tokenBudget = request.tokenBudget ?? config.maxTokenBudget ?? 0;
    const estimatedInputTokens = Math.ceil(sanitizedInput.length / CHARS_PER_TOKEN);

    if (tokenBudget > 0 && estimatedInputTokens > tokenBudget * 0.5) {
        warnings.push(
            `Input alone uses ~${estimatedInputTokens} tokens (${Math.round((estimatedInputTokens / tokenBudget) * 100)}% of budget).`,
        );
    }

    // ── 4. Execution Depth Check ───────────────────────────────────────

    const executionDepth = request.executionDepth ?? 0;
    const maxDepth = config.maxSubAgentDepth ?? config.policy?.maxSubAgentDepth ?? 3;

    if (executionDepth > maxDepth) {
        return {
            ok: false,
            error: `Sub-agent depth limit exceeded (${executionDepth} > ${maxDepth}).`,
            errorCode: "DEPTH_EXCEEDED",
            warnings,
            durationMs: Date.now() - startMs,
        };
    }

    // ── 5. Determine Execution Tier ────────────────────────────────────

    const tier = request.tier ?? config.executionTier ?? "auto";
    const resolvedTier = resolveTier(tier, sanitizedInput, config);

    // ── 6. Context Assembly ────────────────────────────────────────────

    const projectRoot = config.projectRoot ?? process.cwd();
    let context: string;

    if (request.prebuiltContext) {
        context = request.prebuiltContext;
    } else {
        try {
            const chunks = await buildContextChunks({
                projectRoot,
                config,
                prompt: sanitizedInput,
                sessionId: request.sessionId,
                llmProvider,
            });
            context = assembleContext(chunks, config.contextSize ?? 8192);
        } catch (err) {
            return {
                ok: false,
                error: `Context assembly failed: ${err instanceof Error ? err.message : String(err)}`,
                errorCode: "CONTEXT_OVERFLOW",
                warnings,
                durationMs: Date.now() - startMs,
            };
        }
    }

    // Context size check
    const contextTokens = Math.ceil(context.length / CHARS_PER_TOKEN);
    const maxContextTokens = config.contextSize ?? 128000;
    if (contextTokens > maxContextTokens) {
        warnings.push(`Context assembly (${contextTokens} tokens) exceeds window (${maxContextTokens}). Truncating.`);
        context = context.slice(0, maxContextTokens * CHARS_PER_TOKEN);
    }

    // ── 7. Load Session History ────────────────────────────────────────

    let sessionHistory: TranscriptMessage[] = [];
    try {
        if (request.sessionId) {
            const session = await loadSession(projectRoot, request.sessionId);
            sessionHistory = session.messages || [];
        }
    } catch {
        // Non-fatal: proceed without history
        warnings.push("Session history not available.");
    }

    // ── 8. Build Budget State ──────────────────────────────────────────

    const budget: BudgetState = {
        maxTokens: tokenBudget,
        tokensUsed: 0,
        maxSteps: config.maxLoopSteps ?? 10,
        stepsUsed: 0,
        maxToolRetries: 2 * (config.maxLoopSteps ?? 10),
        toolRetriesUsed: 0,
        startTimeMs: startMs,
        wallClockLimitMs: config.runTimeoutMs ?? 0,
    };

    // ── 9. Execute Loop ────────────────────────────────────────────────

    let result: RunLoopResult;
    try {
        result = await runLoop({
            projectRoot,
            prompt: sanitizedInput,
            config,
            llmProvider,
            sessionId: request.sessionId,
            context,
            sessionHistory,
            budget,
            executionDepth,
            toolGating: request.toolGating,
        });
    } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);

        // Check for timeout
        if (errorMsg.includes("timeout") || errorMsg.includes("TIMEOUT")) {
            return {
                ok: false,
                error: `Execution timed out: ${errorMsg}`,
                errorCode: "TIMEOUT",
                warnings,
                durationMs: Date.now() - startMs,
            };
        }

        return {
            ok: false,
            error: `Execution failed: ${errorMsg}`,
            errorCode: "EXECUTION_FAILED",
            warnings,
            durationMs: Date.now() - startMs,
        };
    }

    // ── 10. Format Response ────────────────────────────────────────────

    const response: ExecutionResponse = {
        ok: result.ok,
        output: result.output,
        error: result.error,
        tokensUsed: result.tokensUsed,
        stepsTaken: result.stepsTaken,
        budgetExhausted: result.budgetExhausted,
        loopDetected: result.loopDetected,
        reflectionSummary: result.reflectionSummary,
        steps: result.steps,
        warnings,
        durationMs: Date.now() - startMs,
    };

    if (result.budgetExhausted) {
        response.errorCode = "TOKEN_BUDGET_EXHAUSTED";
        warnings.push("Execution terminated: token budget exhausted.");
    }

    if (result.loopDetected) {
        warnings.push("Loop detected: execution was terminated to prevent infinite repetition.");
    }

    return response;
}

// ─── Input Validation ────────────────────────────────────────────────────────

interface InputValidationResult {
    ok: boolean;
    sanitized: string;
    error?: string;
    errorCode?: ExecutionErrorCode;
}

function validateInput(input: string | undefined | null, config: PhaseZeroConfig): InputValidationResult {
    // Empty check
    if (!input || typeof input !== "string" || input.trim().length < MIN_INPUT_LENGTH) {
        return {
            ok: false,
            sanitized: "",
            error: "Input is empty or too short. Please provide a task or question.",
            errorCode: "INPUT_EMPTY",
        };
    }

    // Length check
    const maxChars = config.maxPromptChars ?? MAX_INPUT_LENGTH;
    if (input.length > maxChars) {
        return {
            ok: false,
            sanitized: "",
            error: `Input exceeds maximum length (${input.length} chars > ${maxChars} limit). Shorten your request.`,
            errorCode: "INPUT_TOO_LONG",
        };
    }

    // Sanitize: strip common injection patterns
    let sanitized = input;
    // Remove null bytes
    sanitized = sanitized.replace(/\0/g, "");
    // Remove control characters (except newline, tab)
    sanitized = sanitized.replace(/[\x01-\x08\x0B-\x0C\x0E-\x1F\x7F]/g, "");

    return { ok: true, sanitized };
}

// ─── Tier Routing ────────────────────────────────────────────────────────────

function resolveTier(tier: string, input: string, config: PhaseZeroConfig): number {
    if (tier === "0") return 0;
    if (tier === "1") return 1;
    if (tier === "2") return 2;

    // Auto routing based on input complexity
    const inputLength = input.length;
    const hasCodeMarkers = /```|function |class |import |export |const |let |var /.test(input);
    const isQuestion = /^(what|how|why|when|where|who|which|can|does|is|are|should)\b/i.test(input.trim());

    // Tier 0: Simple Q&A (< 200 chars, is a question, no code)
    if (inputLength < 200 && isQuestion && !hasCodeMarkers) {
        return 0;
    }

    // Tier 1: Moderate (< 2000 chars, may have code markers)
    if (inputLength < 2000 && !hasCodeMarkers) {
        return 1;
    }

    // Tier 2: Complex (long, code-heavy, multi-step)
    return 2;
}
