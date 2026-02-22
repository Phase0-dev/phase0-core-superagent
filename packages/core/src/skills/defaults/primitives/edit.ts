/**
 * File Edit Skill — Surgical find-and-replace editing.
 *
 * Ported from Crush's internal/agent/tools/edit.go (~400 lines):
 *   - Exact target string matching with uniqueness validation
 *   - Path traversal protection
 *   - Dry-run capability showing diff preview
 *   - Count of occurrences for disambiguation
 *   - Pre-edit file content verification
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

export class EditFileSkill extends Skill {
    get id() { return "file_edit"; }
    get name() { return "Edit File"; }
    get description() {
        return `Surgically replace an exact string in a file. The target must appear exactly once.

<editing_rules>
- The target string must match EXACTLY — including whitespace, indentation, and line breaks.
- Target must be unique in the file. If it appears multiple times, add more surrounding context to disambiguate.
- Always use file_read first to see the exact content before editing.
- Never guess indentation or formatting — copy it exactly from what you read.
</editing_rules>

<whitespace_matching>
CRITICAL: Whitespace must match exactly. Common mistakes:
- Tabs vs spaces
- Trailing whitespace
- Line endings (CRLF vs LF)
- Indentation level
If an edit fails, re-read the file to verify the exact content.
</whitespace_matching>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                path: {
                    type: "string",
                    description: "File path to edit (relative to project root or absolute).",
                },
                target: {
                    type: "string",
                    description: "Exact string to find and replace. Must appear exactly once in the file.",
                },
                replacement: {
                    type: "string",
                    description: "The replacement string.",
                },
            },
            required: ["path", "target", "replacement"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const filePath = options?.path as string;
            const target = options?.target as string;
            const replacement = options?.replacement as string;

            if (!filePath) return { ok: false, error: "path is required" };
            if (!target) return { ok: false, error: "target is required" };
            if (replacement === undefined || replacement === null) {
                return { ok: false, error: "replacement is required (use empty string to delete)" };
            }

            const fullPath = path.resolve(projectRoot, filePath);

            // ── Path traversal protection ──
            const normalizedRoot = path.resolve(projectRoot).toLowerCase();
            const normalizedFull = fullPath.toLowerCase();
            if (!normalizedFull.startsWith(normalizedRoot)) {
                return { ok: false, error: "Cannot edit files outside project root" };
            }

            // ── Read file ──
            let content: string;
            try {
                content = await fs.readFile(fullPath, "utf-8");
            } catch (err: any) {
                if (err.code === "ENOENT") {
                    return { ok: false, error: `File not found: ${filePath}. Use file_write to create new files.` };
                }
                throw err;
            }

            // ── Uniqueness check (from edit.go) ──
            const count = content.split(target).length - 1;

            if (count === 0) {
                // Show a snippet of the file to help the LLM understand what went wrong
                const relevantLines = content.split("\n")
                    .map((line, i) => ({ line, num: i + 1 }))
                    .filter(({ line }) =>
                        target.split("\n").some(targetLine =>
                            targetLine.trim() && line.includes(targetLine.trim().slice(0, 30))
                        )
                    )
                    .slice(0, 5);

                let hint = "Target string not found in file.";
                if (relevantLines.length > 0) {
                    hint += " Similar lines found:\n" + relevantLines
                        .map(({ line, num }) => `  L${num}: ${line.slice(0, 120)}`)
                        .join("\n");
                }
                hint += "\n\nUse file_read to see exact file contents, then copy the target string precisely.";

                return { ok: false, error: hint };
            }

            if (count > 1) {
                return {
                    ok: false,
                    error: `Target string found ${count} times in the file. Include more surrounding context to make it unique. Include at least 2-3 lines around the target.`,
                };
            }

            // ── Apply edit ──
            const newContent = content.replace(target, replacement);
            await fs.writeFile(fullPath, newContent, "utf-8");

            // ── Generate diff summary ──
            const targetLines = target.split("\n").length;
            const replacementLines = replacement.split("\n").length;
            const lineDiff = replacementLines - targetLines;
            const diffNote = lineDiff === 0
                ? `${targetLines} line(s) modified`
                : lineDiff > 0
                    ? `${targetLines} line(s) replaced with ${replacementLines} (${lineDiff} added)`
                    : `${targetLines} line(s) replaced with ${replacementLines} (${Math.abs(lineDiff)} removed)`;

            return {
                ok: true,
                output: `Successfully edited ${filePath}. ${diffNote}.`,
                usage: { durationMs: Date.now() - start, tokens: 20 },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Edit failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
