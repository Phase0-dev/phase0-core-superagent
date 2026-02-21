/**
 * Multi-step agent loop: Reason → Decide tools → Execute → Reflect → (Re-plan?).
 * OpenClaw-level features:
 *   - Token budget tracking across entire run
 *   - Mandatory reflection before termination (LLM or heuristic fallback)
 *   - Re-plan pathway when reflection says goal is incomplete
 *   - Loop detection integration with reflection
 *   - Run/step/tool timeouts
 *   - Compress-every-N with active-task protection
 */
import fs from "node:fs/promises";
import path from "node:path";
import { loadEnabledSkills } from "../../skills/loader.js";
import { buildContext } from "./context-builder.js";
import { logInteraction } from "./logger.js";
import { writeShortTerm, writeLongTerm, compressShortToLong, initializeMemory, } from "./memory.js";
import { appendSessionMessages, loadSession } from "./session-store.js";
import { heuristicToolDecider } from "./tool-decider.js";
import { executeTools } from "./tool-executor.js";
import { LLMToolDecider } from "./llm-tool-decider.js";
import { detectToolCallLoop, recordToolCall, recordToolCallOutcome, } from "./loop-detection.js";
import { performReflection, performHeuristicReflection, } from "./reflection.js";
const RUN_COUNT_FILENAME = ".phasezero/run-count.json";
const DEFAULT_MAX_PROMPT_CHARS = 100_000;
const DEFAULT_MAX_REPLANS = 2;
const defaultDecider = heuristicToolDecider;
function normalizePrompt(prompt, maxChars) {
    const trimmed = (prompt ?? "").trim();
    if (trimmed.length === 0)
        return { value: "", error: "Prompt is empty." };
    if (trimmed.length > maxChars) {
        return { value: trimmed.slice(0, maxChars) + "\n[... truncated ...]", error: undefined };
    }
    return { value: trimmed, error: undefined };
}
function withTimeout(promise, ms, label) {
    if (ms <= 0)
        return promise;
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
    ]);
}
/** Track token usage from an LLM completion response. */
function trackTokens(state, usage) {
    if (!usage)
        return;
    state.tokensUsed = (state.tokensUsed ?? 0) + usage.total_tokens;
}
/** Check if token budget is exceeded. */
function isTokenBudgetExceeded(state) {
    if (!state.tokenBudget || state.tokenBudget <= 0)
        return false;
    return (state.tokensUsed ?? 0) >= state.tokenBudget;
}
async function incrementRunCountAndMaybeCompress(projectRoot, compressEveryRuns, llmProvider, runStartedAt) {
    if (compressEveryRuns <= 0)
        return;
    const filePath = path.join(projectRoot, RUN_COUNT_FILENAME);
    let count = 0;
    try {
        const raw = await fs.readFile(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        count = typeof parsed.count === "number" && parsed.count >= 0 ? parsed.count : 0;
    }
    catch {
        // missing or invalid: start at 0
    }
    count += 1;
    try {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, JSON.stringify({ count }, null, 2), "utf-8");
    }
    catch {
        // best-effort
    }
    if (count % compressEveryRuns === 0) {
        await compressShortToLong(projectRoot, {
            maxToCompress: 10,
            llmProvider,
            protectAfter: runStartedAt,
        }).catch(() => { });
    }
}
/**
 * Multi-step loop with mandatory reflection and re-plan support.
 * Flow: build context → (decide → execute → record) × N → reflect → maybe re-plan → finalize.
 */
export async function runLoop(options) {
    const { projectRoot, config, prompt, sessionId, llmProvider } = options;
    // Default to heuristic, but upgrade to LLM if provider exists and no specific decider passed
    let toolDecider = options.toolDecider;
    if (!toolDecider) {
        if (llmProvider) {
            toolDecider = new LLMToolDecider(llmProvider);
        }
        else {
            toolDecider = defaultDecider;
        }
    }
    const resolvedRoot = path.resolve(projectRoot);
    const maxPromptChars = config.maxPromptChars ?? DEFAULT_MAX_PROMPT_CHARS;
    const { value: normalizedPrompt, error: promptError } = normalizePrompt(prompt, maxPromptChars);
    if (promptError) {
        const state = {
            prompt: prompt.slice(0, 200),
            context: "",
            reasoning: "",
            toolCalls: [],
            toolResults: [],
            reflection: "",
            finalOutput: "",
            stepCount: 0,
            steps: [],
        };
        return { ok: false, output: "", error: promptError, state };
    }
    const maxContextTokens = config.contextSize ?? 8192;
    const maxSteps = config.maxLoopSteps ?? 10;
    const sessionHistoryTurns = config.sessionHistoryTurns ?? 20;
    const bootstrapMaxChars = config.bootstrapMaxChars ?? 20_000;
    const bootstrapTotalMaxChars = config.bootstrapTotalMaxChars ?? 150_000;
    const runTimeoutMs = config.runTimeoutMs ?? 0;
    const stepTimeoutMs = config.stepTimeoutMs ?? 0;
    const compressMemoryEveryRuns = config.compressMemoryEveryRuns ?? 0;
    const maxTokenBudget = config.maxTokenBudget ?? 0;
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const runStartedAt = new Date().toISOString();
    const state = {
        prompt: normalizedPrompt,
        context: "",
        reasoning: "",
        toolCalls: [],
        toolResults: [],
        reflection: "",
        finalOutput: "",
        stepCount: 0,
        steps: [],
        tokensUsed: 0,
        tokenBudget: maxTokenBudget,
        runStartedAt,
    };
    const stepsLog = [];
    const sessionHistory = [];
    const loopWarnings = [];
    let replanCount = 0;
    const runWork = async () => {
        try {
            const sessionEntry = sessionId ? await loadSession(resolvedRoot, sessionId) : { messages: [] };
            sessionHistory.push(...sessionEntry.messages);
            sessionHistory.push({
                role: "user",
                content: normalizedPrompt,
                timestamp: new Date().toISOString(),
            });
            await appendSessionMessages(resolvedRoot, sessionId ?? "default", [
                { role: "user", content: normalizedPrompt, timestamp: new Date().toISOString() },
            ]);
            state.context = await buildContext({
                projectRoot: resolvedRoot,
                activeTask: normalizedPrompt,
                maxContextTokens,
                bootstrapMaxChars,
                bootstrapTotalMaxChars,
                sessionId: sessionId ?? undefined,
                sessionHistoryTurns,
                memoryQuery: normalizedPrompt,
            });
            const skills = await loadEnabledSkills(config);
            const skillMap = new Map(skills.map((s) => [s.id, s]));
            const enabledIds = skills.map((s) => s.id);
            let done = false;
            let finalOutput = "";
            let stepIndex = 0;
            while (!done && stepIndex < maxSteps) {
                // Token budget check at start of each step
                if (isTokenBudgetExceeded(state)) {
                    const msg = `Token budget exceeded (${state.tokensUsed}/${state.tokenBudget}). Stopping run.`;
                    stepsLog.push({
                        stepIndex,
                        reasoning: msg,
                        toolCalls: [],
                        toolResults: [],
                        reflection: msg,
                        done: true,
                    });
                    finalOutput = finalOutput || msg;
                    done = true;
                    break;
                }
                const stepWork = async () => {
                    const deciderResult = await toolDecider.decide({
                        projectRoot: resolvedRoot,
                        prompt: normalizedPrompt,
                        context: state.context,
                        sessionHistory,
                        enabledSkillIds: enabledIds,
                        previousSteps: stepsLog,
                        skills: skills,
                    });
                    const stepEntry = {
                        stepIndex,
                        reasoning: deciderResult.continueReasoning,
                        toolCalls: [],
                        toolResults: [],
                        reflection: "",
                        done: deciderResult.done,
                    };
                    if (deciderResult.done && deciderResult.finalText) {
                        finalOutput = deciderResult.finalText;
                        stepEntry.reflection = "Decider returned final text.";
                        stepEntry.done = true;
                        stepsLog.push(stepEntry);
                        return "break";
                    }
                    if (deciderResult.toolCalls.length === 0) {
                        done = true;
                        finalOutput =
                            deciderResult.finalText ??
                                (stepIndex === 0
                                    ? `[PhaseZero] No tools selected for this request. Context: ${state.context.length} chars. Use a model-driven ToolDecider for LLM-based tool choice.`
                                    : state.finalOutput);
                        stepEntry.reflection = "No tool calls; ending run.";
                        stepEntry.done = true;
                        stepsLog.push(stepEntry);
                        return "break";
                    }
                    // Loop Detection & Recording Pre-Execution
                    const toolCallsToExecute = [];
                    for (const call of deciderResult.toolCalls) {
                        const detection = detectToolCallLoop(state, call.toolId, call.input);
                        if (detection.stuck && detection.level === "critical") {
                            done = true;
                            finalOutput = detection.message;
                            loopWarnings.push(detection.message);
                            stepEntry.reflection = `Loop detection triggered: ${detection.message}`;
                            stepEntry.done = true;
                            stepsLog.push(stepEntry);
                            return "break";
                        }
                        if (detection.stuck && detection.level === "warning") {
                            loopWarnings.push(detection.message);
                        }
                        recordToolCall(state, call.toolId, call.input);
                        toolCallsToExecute.push(call);
                    }
                    const { results, logs } = await executeTools(resolvedRoot, skillMap, toolCallsToExecute, sessionId, { llmProvider });
                    // Record Outcomes
                    for (const r of results) {
                        recordToolCallOutcome(state, {
                            toolName: r.log.toolId,
                            toolParams: r.log.input,
                            result: r.output,
                            error: r.error
                        });
                    }
                    stepEntry.toolCalls = logs;
                    stepEntry.toolResults = results.map((r) => ({
                        toolId: r.log.toolId,
                        output: r.output,
                        error: r.error,
                    }));
                    const outputParts = results.filter((r) => r.ok && r.output !== undefined).map((r) => String(r.output));
                    const errors = results.filter((r) => !r.ok).map((r) => r.error);
                    const allFailed = results.length > 0 && results.every((r) => !r.ok);
                    stepEntry.reflection =
                        outputParts.length > 0
                            ? `Executed ${results.length} tool(s). ${outputParts.length} succeeded.`
                            : errors.length
                                ? `Tool errors: ${errors.join("; ")}`
                                : "Tools executed.";
                    stepsLog.push(stepEntry);
                    for (const r of results) {
                        sessionHistory.push({
                            role: "toolResult",
                            content: typeof r.output === "string" ? r.output : JSON.stringify(r.output ?? r.error),
                            timestamp: new Date().toISOString(),
                            toolName: r.log.toolId,
                        });
                    }
                    state.steps = state.steps ?? [];
                    state.steps.push({
                        reasoning: stepEntry.reasoning ?? "",
                        toolCalls: stepEntry.toolCalls,
                        results: stepEntry.toolResults,
                        reflection: stepEntry.reflection,
                    });
                    if (outputParts.length > 0) {
                        finalOutput = outputParts.join("\n\n");
                        state.finalOutput = finalOutput;
                    }
                    if (errors.length > 0 && !finalOutput) {
                        finalOutput = `Errors: ${errors.join("; ")}`;
                        state.finalOutput = finalOutput;
                    }
                    done = deciderResult.done || stepIndex + 1 >= maxSteps || allFailed;
                    if (done && !finalOutput && outputParts.length > 0)
                        finalOutput = outputParts.join("\n\n");
                    stepIndex++;
                    return "continue";
                }; // stepWork
                try {
                    const stepResult = await withTimeout(stepWork(), stepTimeoutMs, "Step");
                    if (stepResult === "break")
                        break;
                }
                catch (stepErr) {
                    const msg = stepErr instanceof Error ? stepErr.message : String(stepErr);
                    stepsLog.push({
                        stepIndex,
                        reasoning: "",
                        toolCalls: [],
                        toolResults: [],
                        reflection: msg,
                        done: true,
                    });
                    done = true;
                    finalOutput = finalOutput || msg;
                    state.finalOutput = finalOutput;
                    stepIndex++;
                }
            }
            if (!finalOutput && state.steps?.length) {
                const last = state.steps[state.steps.length - 1];
                const lastResults = last?.results;
                const texts = lastResults?.map((r) => (typeof r.output === "string" ? r.output : JSON.stringify(r.output))).filter(Boolean) ?? [];
                finalOutput = texts.join("\n\n") || "[PhaseZero] Run completed; no final text produced.";
            }
            if (!finalOutput)
                finalOutput = "[PhaseZero] Run completed.";
            // ─── MANDATORY REFLECTION ─────────────────────────────────────
            let reflectionResult;
            if (llmProvider?.isReady()) {
                reflectionResult = await performReflection({
                    llmProvider,
                    originalPrompt: normalizedPrompt,
                    steps: stepsLog,
                    finalOutput,
                    replanCount,
                    maxReplans: DEFAULT_MAX_REPLANS,
                    loopWarnings,
                    tokensUsed: state.tokensUsed ?? 0,
                    tokenBudget: maxTokenBudget,
                });
                // Track reflection tokens (estimate: ~300 tokens for the reflection call)
                state.tokensUsed = (state.tokensUsed ?? 0) + 300;
            }
            else {
                reflectionResult = performHeuristicReflection(stepsLog, loopWarnings);
            }
            // ─── RE-PLAN PATHWAY ──────────────────────────────────────────
            if (reflectionResult.shouldReplan &&
                replanCount < DEFAULT_MAX_REPLANS &&
                !isTokenBudgetExceeded(state) &&
                stepIndex < maxSteps) {
                replanCount++;
                const replanPrompt = reflectionResult.newStrategy
                    ? `[RE-PLAN #${replanCount}] Original goal: ${normalizedPrompt}\n\nPrevious approach failed. New strategy: ${reflectionResult.newStrategy}\n\nGaps to address: ${reflectionResult.gaps}`
                    : `[RE-PLAN #${replanCount}] Continue working on: ${normalizedPrompt}\n\nGaps: ${reflectionResult.gaps}`;
                // Log the re-plan as a step
                stepsLog.push({
                    stepIndex: stepIndex,
                    reasoning: `Reflection triggered re-plan #${replanCount}: ${reflectionResult.rawReflection.slice(0, 300)}`,
                    toolCalls: [],
                    toolResults: [],
                    reflection: `Re-planning. Confidence: ${reflectionResult.confidence}. Gaps: ${reflectionResult.gaps}`,
                    done: false,
                });
                stepIndex++;
                // Continue the loop with updated context
                sessionHistory.push({
                    role: "assistant",
                    content: `[Reflection] Goal completion confidence: ${reflectionResult.confidence}. Re-planning because: ${reflectionResult.gaps}`,
                    timestamp: new Date().toISOString(),
                });
                // Run additional steps with the re-plan prompt
                let replanDone = false;
                while (!replanDone && stepIndex < maxSteps && !isTokenBudgetExceeded(state)) {
                    try {
                        const replanDeciderResult = await toolDecider.decide({
                            projectRoot: resolvedRoot,
                            prompt: replanPrompt,
                            context: state.context,
                            sessionHistory,
                            enabledSkillIds: enabledIds,
                            previousSteps: stepsLog,
                            skills: skills,
                        });
                        if (replanDeciderResult.done || replanDeciderResult.toolCalls.length === 0) {
                            if (replanDeciderResult.finalText)
                                finalOutput = replanDeciderResult.finalText;
                            replanDone = true;
                            break;
                        }
                        const replanToolCalls = [];
                        for (const call of replanDeciderResult.toolCalls) {
                            const detection = detectToolCallLoop(state, call.toolId, call.input);
                            if (detection.stuck && detection.level === "critical") {
                                loopWarnings.push(detection.message);
                                replanDone = true;
                                break;
                            }
                            if (detection.stuck && detection.level === "warning") {
                                loopWarnings.push(detection.message);
                            }
                            recordToolCall(state, call.toolId, call.input);
                            replanToolCalls.push(call);
                        }
                        if (replanDone)
                            break;
                        const { results: replanResults, logs: replanLogs } = await executeTools(resolvedRoot, skillMap, replanToolCalls, sessionId, { llmProvider });
                        for (const r of replanResults) {
                            recordToolCallOutcome(state, {
                                toolName: r.log.toolId,
                                toolParams: r.log.input,
                                result: r.output,
                                error: r.error,
                            });
                        }
                        const stepEntry = {
                            stepIndex,
                            reasoning: replanDeciderResult.continueReasoning,
                            toolCalls: replanLogs,
                            toolResults: replanResults.map((r) => ({
                                toolId: r.log.toolId,
                                output: r.output,
                                error: r.error,
                            })),
                            reflection: `Re-plan step. ${replanResults.filter((r) => r.ok).length}/${replanResults.length} tools succeeded.`,
                            done: false,
                        };
                        stepsLog.push(stepEntry);
                        const replanOutputParts = replanResults.filter((r) => r.ok && r.output !== undefined).map((r) => String(r.output));
                        if (replanOutputParts.length > 0) {
                            finalOutput = replanOutputParts.join("\n\n");
                            state.finalOutput = finalOutput;
                        }
                        for (const r of replanResults) {
                            sessionHistory.push({
                                role: "toolResult",
                                content: typeof r.output === "string" ? r.output : JSON.stringify(r.output ?? r.error),
                                timestamp: new Date().toISOString(),
                                toolName: r.log.toolId,
                            });
                        }
                        replanDone = replanDeciderResult.done || replanResults.every((r) => !r.ok);
                        stepIndex++;
                    }
                    catch (err) {
                        replanDone = true;
                    }
                }
                // Second reflection after re-plan (lightweight)
                if (llmProvider?.isReady()) {
                    const secondReflection = await performReflection({
                        llmProvider,
                        originalPrompt: normalizedPrompt,
                        steps: stepsLog,
                        finalOutput,
                        replanCount,
                        maxReplans: DEFAULT_MAX_REPLANS,
                        loopWarnings,
                        tokensUsed: state.tokensUsed ?? 0,
                        tokenBudget: maxTokenBudget,
                    });
                    reflectionResult = secondReflection;
                }
            }
            state.finalOutput = finalOutput;
            state.stepCount = stepIndex;
            state.reasoning = stepsLog[0]?.reasoning ?? "Context loaded.";
            state.reflection = reflectionResult.rawReflection;
            await appendSessionMessages(resolvedRoot, sessionId ?? "default", [
                { role: "assistant", content: finalOutput, timestamp: new Date().toISOString() },
            ]);
            const logEntry = {
                timestamp: new Date().toISOString(),
                sessionId,
                runId,
                userInput: normalizedPrompt,
                reasoning: state.reasoning,
                toolCalls: stepsLog.flatMap((s) => s.toolCalls),
                finalOutput,
                steps: stepsLog,
                messages: sessionHistory.slice(-20),
                metadata: {
                    tokensUsed: state.tokensUsed,
                    tokenBudget: maxTokenBudget,
                    replanCount,
                    reflectionConfidence: reflectionResult.confidence,
                    loopWarnings,
                },
            };
            await logInteraction(resolvedRoot, logEntry);
            await writeShortTerm(resolvedRoot, `User: ${normalizedPrompt.slice(0, 100)} → Output: ${finalOutput.slice(0, 150)}.`);
            if (stepIndex > 0 && normalizedPrompt.length > 20) {
                await writeLongTerm(resolvedRoot, {
                    content: `Task: "${normalizedPrompt.slice(0, 100)}..." → ${finalOutput.slice(0, 200)}`,
                    type: "event",
                    tags: ["agent-run"],
                });
            }
            await incrementRunCountAndMaybeCompress(resolvedRoot, compressMemoryEveryRuns, llmProvider, runStartedAt);
            return {
                ok: true,
                output: finalOutput,
                state,
                runId,
                reflection: reflectionResult,
                tokensUsed: state.tokensUsed,
            };
        }
        catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            state.finalOutput = "";
            const entry = {
                timestamp: new Date().toISOString(),
                sessionId,
                runId,
                userInput: normalizedPrompt,
                reasoning: state.reasoning,
                toolCalls: stepsLog.flatMap((s) => s.toolCalls),
                error: message,
                steps: stepsLog,
                messages: sessionHistory.length ? sessionHistory.slice(-10) : undefined,
            };
            await logInteraction(resolvedRoot, entry).catch(() => { });
            return {
                ok: false,
                output: "",
                error: message,
                state,
                runId,
            };
        }
    }; // runWork
    try {
        return await withTimeout(runWork(), runTimeoutMs, "Run");
    }
    catch (timeoutErr) {
        const message = timeoutErr instanceof Error ? timeoutErr.message : String(timeoutErr);
        state.finalOutput = "";
        await logInteraction(resolvedRoot, {
            timestamp: new Date().toISOString(),
            sessionId,
            runId,
            userInput: normalizedPrompt,
            reasoning: state.reasoning,
            toolCalls: stepsLog.flatMap((s) => s.toolCalls),
            error: message,
            steps: stepsLog,
            messages: sessionHistory.length ? sessionHistory.slice(-10) : undefined,
        }).catch(() => { });
        return {
            ok: false,
            output: "",
            error: message,
            state,
            runId,
        };
    }
}
export async function maybeCompressMemory(projectRoot) {
    return compressShortToLong(path.resolve(projectRoot), { maxToCompress: 10 });
}
export async function ensureRuntimeMemory(projectRoot) {
    await initializeMemory(path.resolve(projectRoot));
}
export async function runBootstrapCycle(projectRoot) {
    const resolved = path.resolve(projectRoot);
    await initializeMemory(resolved);
    await writeLongTerm(resolved, {
        content: "Workspace bootstrapped. BOOTSTRAP.md contains the first-run ritual; follow it in the first conversation.",
        type: "event",
        tags: ["bootstrap"],
    });
    await writeShortTerm(resolved, "Bootstrap cycle completed. Agent runtime and memory are ready.");
    const { markWorkspaceOnboardingComplete } = await import("../workspace.js");
    await markWorkspaceOnboardingComplete(resolved);
}
//# sourceMappingURL=loop.js.map