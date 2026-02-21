import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

export class WriteFileSkill extends Skill {
    get id() { return "file_write"; }
    get name() { return "Write File"; }
    get description() { return "Create a new file or completely overwrite an existing file."; }
    get schema() {
        return {
            type: "object",
            properties: {
                path: { type: "string", description: "Absolute or relative path to the file." },
                content: { type: "string", description: "The content to write to the file." },
            },
            required: ["path", "content"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const filePath = options?.path as string;
            const content = options?.content as string ?? "";
            if (!filePath) throw new Error("Path is required");

            const fullPath = path.resolve(projectRoot, filePath);
            if (!fullPath.startsWith(projectRoot)) {
                throw new Error("Cannot access files outside project root");
            }

            await fs.mkdir(path.dirname(fullPath), { recursive: true });
            await fs.writeFile(fullPath, content, "utf-8");

            const output = `Successfully wrote to ${filePath} (${content.length} chars)`;
            return {
                ok: true,
                output,
                usage: { durationMs: Date.now() - start, tokens: 20 }
            };
        } catch (err) {
            return {
                ok: false,
                error: `Write failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
