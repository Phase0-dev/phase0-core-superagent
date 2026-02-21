import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

export class ReadFileSkill extends Skill {
    get id() { return "file_read"; }
    get name() { return "Read File"; }
    get description() { return "Read contents of a file. Supports line ranges."; }
    get schema() {
        return {
            type: "object",
            properties: {
                path: { type: "string", description: "Absolute or relative path to the file." },
                start_line: { type: "number", description: "Optional start line (1-indexed)." },
                end_line: { type: "number", description: "Optional end line (1-indexed, inclusive)." }
            },
            required: ["path"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const filePath = options?.path as string;
            if (!filePath) throw new Error("Path is required");
            const fullPath = path.resolve(projectRoot, filePath);

            // Basic path traversal protection
            if (!fullPath.startsWith(projectRoot)) {
                throw new Error("Cannot access files outside project root");
            }

            const content = await fs.readFile(fullPath, "utf-8");
            let output = content;
            const lines = content.split("\n");

            const startLine = options?.start_line ? Number(options.start_line) : undefined;
            const endLine = options?.end_line ? Number(options.end_line) : undefined;

            if (startLine !== undefined || endLine !== undefined) {
                const s = Math.max(1, startLine ?? 1) - 1;
                const e = Math.min(lines.length, endLine ?? lines.length);
                const sliced = lines.slice(s, e);
                // Add line numbers for reference
                output = sliced.map((l, i) => `${s + i + 1}: ${l}`).join("\n");
            }

            return {
                ok: true,
                output,
                usage: { durationMs: Date.now() - start, tokens: Math.ceil(output.length / 4) }
            };
        } catch (err) {
            return {
                ok: false,
                error: `Read failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
