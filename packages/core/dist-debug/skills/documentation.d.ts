import { Skill } from "./skill.js";
import type { SkillResult } from "./types.js";
export declare class DocumentationSkill extends Skill {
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
export declare const documentationSkill: import("./types.js").SkillDescriptor;
