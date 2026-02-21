import os from "node:os";
import path from "node:path";
import { DEFAULT_CONFIG } from "./schema.js";
const STATE_DIRNAME = ".phasezero";
const CONFIG_FILENAME = "phasezero.json";
function getHomeDir() {
    const home = process.env.PHASEZERO_HOME ?? process.env.HOME ?? os.homedir();
    if (!home)
        throw new Error("Could not resolve home directory");
    return path.resolve(home);
}
/** State directory for global mutable data (config, caches). Default: ~/.phasezero */
export function resolveStateDir() {
    const override = process.env.PHASEZERO_STATE_DIR?.trim();
    if (override)
        return path.resolve(override);
    return path.join(getHomeDir(), STATE_DIRNAME);
}
/** Path to the main config file. When projectRoot is set, use project-local phasezero.json. */
export function resolveConfigPath(opts) {
    if (opts.projectRoot) {
        return path.join(path.resolve(opts.projectRoot), CONFIG_FILENAME);
    }
    return path.join(resolveStateDir(), CONFIG_FILENAME);
}
/** Create default config object for a given project root. */
export function createDefaultConfig(projectRoot, existing) {
    return {
        projectRoot,
        projectName: existing?.projectName ?? "",
        githubRepo: existing?.githubRepo ?? "",
        agentPowerLevel: existing?.agentPowerLevel ?? "medium",
        skillsEnabled: existing?.skillsEnabled ?? {},
        contextSize: existing?.contextSize ?? DEFAULT_CONFIG.contextSize,
        bootstrapMaxChars: existing?.bootstrapMaxChars ?? DEFAULT_CONFIG.bootstrapMaxChars,
        bootstrapTotalMaxChars: existing?.bootstrapTotalMaxChars ?? DEFAULT_CONFIG.bootstrapTotalMaxChars,
        maxLoopSteps: existing?.maxLoopSteps ?? DEFAULT_CONFIG.maxLoopSteps,
        sessionHistoryTurns: existing?.sessionHistoryTurns ?? DEFAULT_CONFIG.sessionHistoryTurns,
        runTimeoutMs: existing?.runTimeoutMs ?? DEFAULT_CONFIG.runTimeoutMs,
        stepTimeoutMs: existing?.stepTimeoutMs ?? DEFAULT_CONFIG.stepTimeoutMs,
        compressMemoryEveryRuns: existing?.compressMemoryEveryRuns ?? DEFAULT_CONFIG.compressMemoryEveryRuns,
        maxPromptChars: existing?.maxPromptChars ?? DEFAULT_CONFIG.maxPromptChars,
        maxTokenBudget: existing?.maxTokenBudget ?? DEFAULT_CONFIG.maxTokenBudget,
        server: {
            port: existing?.server?.port ?? DEFAULT_CONFIG.server.port,
        },
        llm: existing?.llm ?? DEFAULT_CONFIG.llm,
    };
}
//# sourceMappingURL=paths.js.map