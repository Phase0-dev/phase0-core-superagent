/**
 * Config load/save: read JSON from config path, apply defaults, validate;
 * write back on new-project, link-project, or UI save.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createDefaultConfig, resolveConfigPath, resolveStateDir } from "./paths.js";
import { DEFAULT_CONFIG } from "./schema.js";
/** Load config from path. Creates state dir and default config file if missing. */
export async function loadConfig(configPath) {
    const pathToUse = configPath ?? resolveConfigPath({});
    const stateDir = resolveStateDir();
    try {
        await fs.mkdir(stateDir, { recursive: true });
    }
    catch {
        // ignore
    }
    let raw;
    try {
        raw = await fs.readFile(pathToUse, "utf-8");
    }
    catch {
        const projectRoot = path.dirname(pathToUse) === stateDir ? undefined : path.dirname(path.dirname(pathToUse));
        return createDefaultConfig(projectRoot ?? process.cwd(), {});
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        return { ...DEFAULT_CONFIG, projectRoot: path.dirname(pathToUse) === stateDir ? undefined : path.dirname(path.dirname(pathToUse)) };
    }
    if (!parsed || typeof parsed !== "object") {
        return { ...DEFAULT_CONFIG };
    }
    const o = parsed;
    const merged = {
        projectRoot: typeof o.projectRoot === "string" ? o.projectRoot : DEFAULT_CONFIG.projectRoot,
        projectName: typeof o.projectName === "string" ? o.projectName : DEFAULT_CONFIG.projectName,
        githubRepo: typeof o.githubRepo === "string" ? o.githubRepo : DEFAULT_CONFIG.githubRepo,
        agentPowerLevel: o.agentPowerLevel === "low" || o.agentPowerLevel === "medium" || o.agentPowerLevel === "high"
            ? o.agentPowerLevel
            : DEFAULT_CONFIG.agentPowerLevel,
        skillsEnabled: o.skillsEnabled && typeof o.skillsEnabled === "object" && !Array.isArray(o.skillsEnabled)
            ? o.skillsEnabled
            : { ...DEFAULT_CONFIG.skillsEnabled },
        contextSize: typeof o.contextSize === "number" && o.contextSize > 0 ? o.contextSize : DEFAULT_CONFIG.contextSize,
        bootstrapMaxChars: typeof o.bootstrapMaxChars === "number" && o.bootstrapMaxChars > 0
            ? o.bootstrapMaxChars
            : DEFAULT_CONFIG.bootstrapMaxChars,
        bootstrapTotalMaxChars: typeof o.bootstrapTotalMaxChars === "number" && o.bootstrapTotalMaxChars > 0
            ? o.bootstrapTotalMaxChars
            : DEFAULT_CONFIG.bootstrapTotalMaxChars,
        maxLoopSteps: typeof o.maxLoopSteps === "number" && o.maxLoopSteps > 0 ? o.maxLoopSteps : DEFAULT_CONFIG.maxLoopSteps,
        sessionHistoryTurns: typeof o.sessionHistoryTurns === "number" && o.sessionHistoryTurns >= 0
            ? o.sessionHistoryTurns
            : DEFAULT_CONFIG.sessionHistoryTurns,
        runTimeoutMs: typeof o.runTimeoutMs === "number" && o.runTimeoutMs >= 0 ? o.runTimeoutMs : DEFAULT_CONFIG.runTimeoutMs,
        stepTimeoutMs: typeof o.stepTimeoutMs === "number" && o.stepTimeoutMs >= 0 ? o.stepTimeoutMs : DEFAULT_CONFIG.stepTimeoutMs,
        compressMemoryEveryRuns: typeof o.compressMemoryEveryRuns === "number" && o.compressMemoryEveryRuns >= 0
            ? o.compressMemoryEveryRuns
            : DEFAULT_CONFIG.compressMemoryEveryRuns,
        maxPromptChars: typeof o.maxPromptChars === "number" && o.maxPromptChars > 0 ? o.maxPromptChars : DEFAULT_CONFIG.maxPromptChars,
        server: {
            port: typeof o.server?.port === "number"
                ? o.server.port
                : DEFAULT_CONFIG.server.port,
        },
        llm: o.llm && typeof o.llm === "object"
            ? {
                provider: typeof o.llm.provider === "string" ? o.llm.provider : "openai",
                baseUrl: typeof o.llm.baseUrl === "string" ? o.llm.baseUrl : undefined,
                apiKey: typeof o.llm.apiKey === "string" ? o.llm.apiKey : undefined,
                model: typeof o.llm.model === "string" ? o.llm.model : undefined,
                timeoutMs: typeof o.llm.timeoutMs === "number" ? o.llm.timeoutMs : undefined,
            }
            : DEFAULT_CONFIG.llm,
    };
    return merged;
}
/** Write config to path. Ensures parent directory exists. */
export async function writeConfig(configPath, config) {
    const dir = path.dirname(configPath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(configPath, JSON.stringify(config, null, 2), "utf-8");
}
//# sourceMappingURL=io.js.map