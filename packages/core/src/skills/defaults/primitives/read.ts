/**
 * File Read Skill — Production-grade file reading.
 *
 * Ported from Crush's internal/agent/tools/view.go (389 lines):
 *   - Line range support with line numbers (view.go:230-253)
 *   - File size limit (5MB, view.go:55-56)
 *   - Max line length truncation (2000 chars, view.go:57)
 *   - <file></file> XML wrapping for LLM clarity (view.go:198-207)
 *   - "Did you mean?" file suggestions on not-found (view.go:123-144)
 *   - Directory detection (view.go:152-154)
 *   - Path traversal protection
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

// ─── Constants (from view.go:53-58) ──────────────────────────────────────────

const MAX_READ_SIZE = 5 * 1024 * 1024; // 5MB
const DEFAULT_READ_LIMIT = 2000;        // lines
const MAX_LINE_LENGTH = 2000;           // chars per line

// ─── Line Number Formatting (from view.go:230-253) ───────────────────────────

function addLineNumbers(content: string, startLine: number): string {
    if (!content) return "";

    const lines = content.split("\n");
    return lines.map((line, i) => {
        const lineNum = i + startLine;
        const numStr = String(lineNum);
        const padded = numStr.length >= 6 ? numStr : numStr.padStart(6);
        // Truncate extremely long lines (view.go:288-290)
        const truncatedLine = line.length > MAX_LINE_LENGTH
            ? line.slice(0, MAX_LINE_LENGTH) + "..."
            : line;
        return `${padded}|${truncatedLine}`;
    }).join("\n");
}

// ─── Find Similar Files (from view.go:123-144) ──────────────────────────────

async function findSimilarFiles(filePath: string): Promise<string[]> {
    try {
        const dir = path.dirname(filePath);
        const base = path.basename(filePath).toLowerCase();
        const entries = await fs.readdir(dir);
        const suggestions: string[] = [];

        for (const entry of entries) {
            const entryLower = entry.toLowerCase();
            if (entryLower.includes(base) || base.includes(entryLower)) {
                suggestions.push(path.join(dir, entry));
                if (suggestions.length >= 3) break;
            }
        }
        return suggestions;
    } catch {
        return [];
    }
}

// ─── Skill Class ─────────────────────────────────────────────────────────────

export class ReadFileSkill extends Skill {
    get id() { return "file_read"; }
    get name() { return "Read File"; }
    get description() {
        return `Read file contents with line numbers. Supports line range selection.

<usage>
- Returns file content wrapped in <file></file> tags with line numbers.
- Large files are truncated with a note about remaining lines.
- Max file size: 5MB. Max line length: 2000 chars.
- If file not found, suggests similar filenames.
</usage>

<usage_notes>
- Use offset and limit for large files instead of reading everything.
- Line numbers are 1-indexed in the output.
- Binary files and non-UTF-8 content will return an error.
</usage_notes>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                path: {
                    type: "string",
                    description: "Absolute or relative path to the file.",
                },
                offset: {
                    type: "number",
                    description: "Line number to start reading from (0-based). Default 0.",
                },
                limit: {
                    type: "number",
                    description: `Number of lines to read. Default ${DEFAULT_READ_LIMIT}.`,
                },
            },
            required: ["path"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const filePath = options?.path as string;
            if (!filePath) return { ok: false, error: "path is required" };

            const fullPath = path.resolve(projectRoot, filePath);

            // ── Path traversal protection ──
            const normalizedRoot = path.resolve(projectRoot).toLowerCase();
            const normalizedFull = fullPath.toLowerCase();
            if (!normalizedFull.startsWith(normalizedRoot)) {
                return { ok: false, error: "Cannot access files outside project root" };
            }

            // ── Check file exists (view.go:120-149) ──
            let fileInfo;
            try {
                fileInfo = await fs.stat(fullPath);
            } catch (err: any) {
                if (err.code === "ENOENT") {
                    const suggestions = await findSimilarFiles(fullPath);
                    const suggestionText = suggestions.length > 0
                        ? `\n\nDid you mean one of these?\n${suggestions.join("\n")}`
                        : "";
                    return { ok: false, error: `File not found: ${filePath}${suggestionText}` };
                }
                throw err;
            }

            // ── Directory check (view.go:152-154) ──
            if (fileInfo.isDirectory()) {
                return { ok: false, error: `Path is a directory, not a file: ${filePath}` };
            }

            // ── Size check (view.go:157-160) ──
            if (fileInfo.size > MAX_READ_SIZE) {
                return {
                    ok: false,
                    error: `File is too large (${fileInfo.size} bytes). Maximum size is ${MAX_READ_SIZE} bytes.`,
                };
            }

            // ── Read with offset/limit (view.go:255-304) ──
            const offset = Math.max(0, Number(options?.offset) || 0);
            const limit = Math.max(1, Number(options?.limit) || DEFAULT_READ_LIMIT);

            const content = await fs.readFile(fullPath, "utf-8");
            const allLines = content.split("\n");
            const totalLineCount = allLines.length;

            const slicedLines = allLines.slice(offset, offset + limit);

            // ── Format output with line numbers and XML wrapping (view.go:198-207) ──
            let output = "<file>\n";
            output += addLineNumbers(slicedLines.join("\n"), offset + 1);

            // Note about remaining lines
            if (totalLineCount > offset + slicedLines.length) {
                output += `\n\n(File has ${totalLineCount} total lines. Use 'offset' parameter to read beyond line ${offset + slicedLines.length})`;
            }
            output += "\n</file>";

            return {
                ok: true,
                output,
                usage: {
                    durationMs: Date.now() - start,
                    tokens: Math.ceil(output.length / 4),
                    outputSize: output.length,
                },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Read failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
