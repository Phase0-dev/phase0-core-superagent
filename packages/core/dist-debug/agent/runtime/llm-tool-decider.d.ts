import type { ToolDecider, ToolDeciderResult, StepLogEntry } from "./types.js";
import type { LLMProvider } from "../../llm/provider.js";
import type { SkillDescriptor } from "../../skills/types.js";
export declare class LLMToolDecider implements ToolDecider {
    private llm;
    constructor(llm: LLMProvider);
    decide(params: {
        projectRoot: string;
        prompt: string;
        context: string;
        sessionHistory: import("./types.js").TranscriptMessage[];
        enabledSkillIds: string[];
        previousSteps: StepLogEntry[];
        skills: SkillDescriptor[];
    }): Promise<ToolDeciderResult>;
}
