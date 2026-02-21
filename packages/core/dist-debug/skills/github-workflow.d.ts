import { Skill } from "./skill.js";
import type { SkillResult } from "./types.js";
export declare class GithubWorkflowSkill extends Skill {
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
        };
        required: string[];
    };
    run(args: import("./types.js").SkillRunArgs): Promise<SkillResult>;
}
export declare const githubWorkflowSkill: import("./types.js").SkillDescriptor;
