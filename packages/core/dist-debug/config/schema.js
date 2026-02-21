/**
 * PhaseZero config schema: TypeScript types for project name, GitHub repo,
 * agent power level, skills toggles, context size, server port.
 */
export const DEFAULT_CONFIG = {
    projectRoot: undefined,
    projectName: "",
    githubRepo: "",
    agentPowerLevel: "medium",
    skillsEnabled: {},
    contextSize: 8192,
    bootstrapMaxChars: 20_000,
    bootstrapTotalMaxChars: 150_000,
    maxLoopSteps: 10,
    sessionHistoryTurns: 20,
    runTimeoutMs: 0,
    stepTimeoutMs: 0,
    compressMemoryEveryRuns: 5,
    maxPromptChars: 100_000,
    maxTokenBudget: 0,
    server: { port: 38789 },
    llm: {
        provider: "openai",
        model: "gpt-4-turbo-preview",
    },
};
//# sourceMappingURL=schema.js.map