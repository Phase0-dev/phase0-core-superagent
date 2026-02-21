import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

export class EditFileSkill extends Skill {
    get id() { return "file_edit"; }
    get name() { return "Edit File"; }
    get description() { return "Surgically replace a string in a file."; }
    get schema() {
        return {
            type: "object",
            properties: {
                path: { type: "string", description: "File path." },
                target: { type: "string", description: "Exact string to replace (must be unique)." },
                replacement: { type: "string", description: "The replacement string." }
            },
            required: ["path", "target", "replacement"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const filePath = options?.path as string;
            const target = options?.target as string;
            const replacement = options?.replacement as string;

            if (!filePath || !target || replacement === undefined) {
                throw new Error("path, target, and replacement are required");
            }

            const fullPath = path.resolve(projectRoot, filePath);
            if (!fullPath.startsWith(projectRoot)) {
                throw new Error("Cannot access files outside project root");
            }

            const content = await fs.readFile(fullPath, "utf-8");
            const count = content.split(target).length - 1;

            if (count === 0) {
                throw new Error("Target string not found in file. Use file_read to get exact contents first.");
            }
            if (count > 1) {
                throw new Error(`Target string found ${count} times. Provide more context to make it unique.`);
            }

            const newContent = content.replace(target, replacement);
            await fs.writeFile(fullPath, newContent, "utf-8");

            const output = `Successfully replaced target in ${filePath}`;
            return {
                ok: true,
                output,
                usage: { durationMs: Date.now() - start, tokens: 20 }
            };
        } catch (err) {
            return {
                ok: false,
                error: `Edit failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
