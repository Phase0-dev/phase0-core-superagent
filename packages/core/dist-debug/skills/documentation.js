import { Skill } from "./skill.js";
export class DocumentationSkill extends Skill {
    get id() {
        return "documentation";
    }
    get name() {
        return "Documentation";
    }
    get description() {
        return "Generate, update, or analyze project documentation (README, comments, etc.).";
    }
    get schema() {
        return {
            type: "object",
            properties: {
                prompt: { type: "string", description: "What to document" },
            },
            required: ["prompt"],
        };
    }
    async run(args) {
        return {
            ok: true,
            output: `[DocumentationSkill] Would document: "${args.prompt}"`,
        };
    }
}
export const documentationSkill = new DocumentationSkill().toDescriptor();
//# sourceMappingURL=documentation.js.map