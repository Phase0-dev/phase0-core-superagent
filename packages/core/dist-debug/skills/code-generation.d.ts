import { Skill } from "./skill.js";
import type { SkillResult, SkillRunArgs } from "./types.js";
/**
 * Code generation skill with real LLM reasoning.
 * When an LLM provider is available, the skill:
 *   1. Builds a code-generation-specific prompt
 *   2. Calls the LLM to generate actual code
 *   3. Returns the generated code with metadata
 *
 * Falls back to a structured placeholder if no LLM is available.
 */
export declare class CodeGenerationSkill extends Skill {
    get id(): string;
    get name(): string;
    get description(): string;
    get schema(): {
        type: string;
        properties: {
            prompt: {
                type: string;
                description: string;
            };
            options: {
                type: string;
                properties: {
                    language: {
                        type: string;
                        description: string;
                    };
                    path: {
                        type: string;
                        description: string;
                    };
                };
            };
        };
        required: string[];
    };
    run(args: SkillRunArgs): Promise<SkillResult>;
    private generateWithLLM;
}
export declare const codeGenerationSkill: import("./types.js").SkillDescriptor;
