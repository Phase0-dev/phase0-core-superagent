/**
 * File Write Skill — Create or overwrite files.
 *
 * Ported from Crush's internal/agent/tools/write.go (~150 lines):
 *   - Auto-create parent directories
 *   - Path traversal protection
 *   - Content size reporting
 *   - Overwrite detection
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

export class WriteFileSkill extends Skill {
    get id() { return "file_write"; }
    get name() { return "Write File"; }
    get description() {
        return `Create a new file or completely overwrite an existing file with new content.

<usage_notes>
- Parent directories are created automatically if they don't exist.
- Use file_edit for surgical changes to existing files.
- Use file_write only for new files or complete rewrites.
- NEVER use file_write to make small changes to large files — use file_edit instead.
</usage_notes>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                path: {
                    type: "string",
                    description: "File path to write (relative to project root or absolute).",
                },
                content: {
                    type: "string",
                    description: "Complete content to write to the file.",
                },
            },
            required: ["path", "content"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const filePath = options?.path as string;
            const content = options?.content as string ?? "";
            if (!filePath) return { ok: false, error: "path is required" };

            const fullPath = path.resolve(projectRoot, filePath);

            // ── Path traversal protection ──
            const normalizedRoot = path.resolve(projectRoot).toLowerCase();
            const normalizedFull = fullPath.toLowerCase();
            if (!normalizedFull.startsWith(normalizedRoot)) {
                return { ok: false, error: "Cannot write files outside project root" };
            }

            // ── Check if file exists (for overwrite notice) ──
            let isOverwrite = false;
            try {
                await fs.stat(fullPath);
                isOverwrite = true;
            } catch { /* file doesn't exist, normal create */ }

            // ── Create parent directories ──
            await fs.mkdir(path.dirname(fullPath), { recursive: true });

            // ── Write file ──
            await fs.writeFile(fullPath, content, "utf-8");

            const lineCount = content.split("\n").length;
            const action = isOverwrite ? "Overwrote" : "Created";
            const output = `${action} ${filePath} (${content.length} chars, ${lineCount} lines)`;

            return {
                ok: true,
                output,
                usage: {
                    durationMs: Date.now() - start,
                    tokens: 20,
                    outputSize: content.length,
                },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Write failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
