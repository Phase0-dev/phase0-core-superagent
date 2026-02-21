/**
 * Skill contract: each skill has id, name, description, and optional run(args).
 * Skills are code-generation, documentation, GitHub workflow, etc.
 */
export interface SkillDescriptor {
    id: string;
    name: string;
    description: string;
    /** Optional execution. Args can include projectRoot, prompt, options. */
    run?(args: SkillRunArgs): Promise<SkillResult>;
}
export interface SkillRunArgs {
    projectRoot: string;
    prompt: string;
    options?: Record<string, unknown>;
    llmProvider?: import("../llm/provider.js").LLMProvider;
}
export interface SkillResult {
    ok: boolean;
    output?: string;
    error?: string;
}
