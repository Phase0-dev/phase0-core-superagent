import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

export class TodoWriteSkill extends Skill {
    get id() { return "todo_write"; }
    get name() { return "Todo List Writer"; }
    get description() { return "Write a persistent task scratchpad to coordinate work across sessions."; }
    get schema() {
        return {
            type: "object",
            properties: {
                content: { type: "string", description: "Markdown content to save in the todo list." }
            },
            required: ["content"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const content = options?.content as string;
            if (!content) throw new Error("Content is required");

            const todoPath = path.resolve(projectRoot, ".phasezero", "todo.md");
            await fs.mkdir(path.dirname(todoPath), { recursive: true }).catch(() => { });
            await fs.writeFile(todoPath, content, "utf-8");

            return {
                ok: true,
                output: `Successfully updated .phasezero/todo.md`,
                usage: { durationMs: Date.now() - start, tokens: 20 }
            };
        } catch (err) {
            return {
                ok: false,
                error: `TodoWrite failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
