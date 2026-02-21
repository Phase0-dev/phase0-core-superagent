import { Skill } from "../registry/base.js";
import type { SkillResult } from "../registry/types.js";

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

  async run(args: import("../registry/types.js").SkillRunArgs): Promise<SkillResult> {
    const topic = (args.prompt ?? args.options?.topic ?? args.options?.what ?? "").trim();
    if (!topic) {
      return {
        ok: false,
        error: "DocumentationSkill requires a prompt (what to document).",
        output: undefined,
      };
    }
    return {
      ok: true,
      output: `[DocumentationSkill] Will document: ${topic}. Use code-generation skill for actual file edits.`,
    };
  }
}

export const documentationSkill = new DocumentationSkill().toDescriptor();
