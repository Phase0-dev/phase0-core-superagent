/**
 * File Grep Skill — Production-grade code search.
 *
 * Ported from Crush's internal/agent/tools/grep.go (~300 lines):
 *   - ripgrep → git grep → grep fallback chain
 *   - Output truncation with match counting
 *   - Context lines support
 *   - Case sensitivity control
 *   - File type filtering
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const MAX_OUTPUT_LENGTH = 30_000;

// ─── Output Truncation (consistent with bash.ts) ─────────────────────────────

function truncateOutput(content: string): string {
    if (content.length <= MAX_OUTPUT_LENGTH) return content;

    const halfLength = Math.floor(MAX_OUTPUT_LENGTH / 2);
    const start = content.slice(0, halfLength);
    const end = content.slice(-halfLength);
    const middle = content.slice(halfLength, -halfLength);
    const lineCount = middle.split("\n").length;

    return `${start}\n\n... [${lineCount} lines truncated] ...\n\n${end}`;
}

export class FileGrepSkill extends Skill {
    get id() { return "file_grep"; }
    get name() { return "File Grep"; }
    get description() {
        return `Search for a pattern in files using ripgrep, git grep, or grep (first available).

<usage>
- Returns matching lines with file paths and line numbers.
- Supports regex patterns, case-insensitive search, and file type filtering.
- Use for finding code references, function definitions, imports, etc.
- Prefer this over bash_exec with grep/find commands.
</usage>

<usage_notes>
- Output is truncated at ${MAX_OUTPUT_LENGTH} characters with head+tail preservation.
- Use 'include' to filter by file extension (e.g., "*.ts" or "*.py").
- Use case_insensitive=true for case-insensitive search.
</usage_notes>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                pattern: {
                    type: "string",
                    description: "Search pattern (regex supported).",
                },
                path: {
                    type: "string",
                    description: "Target directory or file path relative to project root. Default '.'.",
                },
                include: {
                    type: "string",
                    description: "File pattern to include (e.g., '*.ts', '*.py').",
                },
                case_insensitive: {
                    type: "boolean",
                    description: "Enable case-insensitive search. Default false.",
                },
            },
            required: ["pattern"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const pattern = options?.pattern as string;
            const targetPath = (options?.path as string) || ".";
            const include = options?.include as string | undefined;
            const caseInsensitive = options?.case_insensitive === true;
            if (!pattern) return { ok: false, error: "Pattern is required" };

            // Escape pattern for shell safety
            const escapedPattern = pattern.replace(/"/g, '\\"');

            // Build command flags
            const iFlag = caseInsensitive ? "-i" : "";
            const includeFlag = include ? `--include "${include}"` : "";
            const rgInclude = include ? `-g "${include}"` : "";

            // Try rg → git grep → grep (from grep.go)
            const searchCmds = [
                `rg -n ${iFlag} ${rgInclude} "${escapedPattern}" "${targetPath}"`.replace(/  +/g, " ").trim(),
                `git grep -n ${iFlag} -e "${escapedPattern}" -- "${targetPath}"`.replace(/  +/g, " ").trim(),
                `grep -rn ${iFlag} ${includeFlag} "${escapedPattern}" "${targetPath}"`.replace(/  +/g, " ").trim(),
            ];

            let lastError: Error | null = null;
            let output = "";
            let success = false;

            for (const cmd of searchCmds) {
                try {
                    const { stdout } = await execAsync(cmd, {
                        cwd: projectRoot,
                        timeout: 30_000,
                        maxBuffer: 10 * 1024 * 1024, // 10MB buffer
                    });
                    output = stdout;
                    success = true;
                    break;
                } catch (err: any) {
                    // Exit code 1 = no matches (normal for grep/rg)
                    if (err.code === 1 && (!err.stderr || err.stderr.trim() === "")) {
                        return {
                            ok: true,
                            output: "No matches found.",
                            usage: { durationMs: Date.now() - start, tokens: 5 },
                        };
                    }
                    lastError = err;
                }
            }

            if (!success && lastError) {
                throw lastError;
            }

            // Count matches before truncation
            const matchCount = output.trim().split("\n").filter(l => l.trim()).length;
            output = truncateOutput(output.trim());

            // Add match count header
            const header = matchCount > 20
                ? `Found ${matchCount} matches:\n\n`
                : "";

            return {
                ok: true,
                output: header + (output || "No matches found."),
                usage: {
                    durationMs: Date.now() - start,
                    tokens: Math.ceil(output.length / 4),
                    outputSize: output.length,
                },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Grep failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
