import { runLoop } from "./runtime/loop.js";
/** Agent is given projectRoot and passes it to runtime; no file access outside project without explicit permission. */
export class Agent {
    projectRoot;
    config;
    constructor(projectRoot, config) {
        this.projectRoot = projectRoot;
        this.config = config;
    }
    /** Run the full agent loop: context build, reason, tools, reflect, output; log and update memory. */
    async run(prompt, options) {
        const { createProviderFromPreset } = await import("../llm/registry.js");
        const llmProvider = this.config.llm ? createProviderFromPreset(this.config.llm.provider, {
            apiKey: this.config.llm.apiKey,
            baseUrl: this.config.llm.baseUrl,
            model: this.config.llm.model,
            timeoutMs: this.config.llm.timeoutMs,
        }) : undefined;
        const result = await runLoop({
            projectRoot: this.projectRoot,
            config: this.config,
            prompt,
            sessionId: options?.sessionId,
            llmProvider,
        });
        return {
            ok: result.ok,
            output: result.output,
            error: result.error,
        };
    }
}
/** Create an agent for the given project root and config. */
export function createAgent(projectRoot, config) {
    return new Agent(projectRoot, config);
}
//# sourceMappingURL=agent.js.map