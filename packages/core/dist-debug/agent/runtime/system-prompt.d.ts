import type { SkillDescriptor } from "../../skills/types.js";
export interface SystemPromptParams {
    skills: SkillDescriptor[];
    projectRoot: string;
    os?: string;
    userTimezone?: string;
    safetyMode?: "strict" | "relaxed";
    toolCallStyle?: "verbose" | "concise";
}
export declare function buildSystemPrompt(params: SystemPromptParams): string;
