export const DEFAULT_TOOL_TIMEOUT_MS = 60_000;
export const MAX_TOOL_OUTPUT_CHARS = 10_000;
function truncateForLog(value) {
    if (value === null || value === undefined)
        return value;
    const s = typeof value === "string" ? value : JSON.stringify(value);
    if (s.length <= MAX_TOOL_OUTPUT_CHARS)
        return value;
    return s.slice(0, MAX_TOOL_OUTPUT_CHARS) + "\n[... truncated ...]";
}
function truncateOutput(out) {
    if (out === null || out === undefined)
        return out;
    const s = typeof out === "string" ? out : JSON.stringify(out);
    if (s.length <= MAX_TOOL_OUTPUT_CHARS)
        return out;
    return s.slice(0, MAX_TOOL_OUTPUT_CHARS) + "\n[... truncated ...]";
}
function withTimeout(promise, ms) {
    if (ms <= 0)
        return promise;
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Tool timed out after ${ms}ms`)), ms)),
    ]);
}
/**
 * Execute a skill/tool by id with given input. Optional per-tool timeout;
 * output and log output are truncated to avoid unbounded size.
 */
export async function executeTool(projectRoot, skillId, skill, input, sessionId, options = {}) {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
    const start = Date.now();
    const log = {
        toolId: skillId,
        input: { prompt: input.prompt, options: input.options },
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
            prompt: input.prompt,
            options: input.options,
            llmProvider: options.llmProvider,
        });
        const result = await withTimeout(runPromise, timeoutMs);
        const durationMs = Date.now() - start;
        const output = result?.output ?? result;
        log.output = truncateForLog(output);
        log.durationMs = durationMs;
        if (result?.error)
            log.error = result.error;
        return {
            ok: result?.ok ?? false,
            output: truncateOutput(output),
            error: result?.error,
            durationMs,
            log,
        };
    }
    catch (err) {
        const durationMs = Date.now() - start;
        const message = err instanceof Error ? err.message : String(err);
        log.error = message;
        log.durationMs = durationMs;
        return {
            ok: false,
            error: message,
            durationMs,
            log,
        };
    }
}
/**
 * Execute multiple tools in sequence and return all results plus combined log.
 */
export async function executeTools(projectRoot, skills, calls, sessionId, options = {}) {
    const timeoutMs = options.timeoutMsPerTool ?? DEFAULT_TOOL_TIMEOUT_MS;
    const llmProvider = options.llmProvider;
    const results = [];
    const logs = [];
    for (const call of calls) {
        const skill = skills.get(call.toolId);
        if (!skill) {
            results.push({
                ok: false,
                error: `Unknown tool: ${call.toolId}`,
                durationMs: 0,
                log: { toolId: call.toolId, input: call.input, error: "unknown tool" },
            });
            logs.push(results[results.length - 1].log);
            continue;
        }
        const res = await executeTool(projectRoot, call.toolId, skill, call.input, sessionId, { timeoutMs, llmProvider });
        results.push(res);
        logs.push(res.log);
    }
    return { results, logs };
}
//# sourceMappingURL=tool-executor.js.map