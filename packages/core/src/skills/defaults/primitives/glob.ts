/**
 * File Glob Skill — Find files matching a pattern.
 *
 * Ported from Crush's internal/agent/tools/glob.go (~100 lines):
 *   - Cross-platform file finding (fd → find → dir)
 *   - Output truncation
 *   - Relative path formatting
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const MAX_RESULTS = 1000;

export class FileGlobSkill extends Skill {
    get id() { return "file_glob"; }
    get name() { return "File Glob"; }
    get description() {
        return `Find files matching a pattern in the project.

<usage>
- Use to discover files before reading or editing them.
- Supports glob patterns like '*.ts', 'src/**/*.tsx', 'test/*.spec.js'.
- Results are relative to project root, capped at ${MAX_RESULTS} matches.
- Prefer this over bash_exec with 'find' or 'dir' commands.
</usage>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                pattern: {
                    type: "string",
                    description: "Glob pattern to match files (e.g., '*.ts', 'src/**/*.tsx').",
                },
                path: {
                    type: "string",
                    description: "Directory to search from (relative to project root). Default '.'.",
                },
            },
            required: ["pattern"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const pattern = options?.pattern as string;
            const searchPath = (options?.path as string) || ".";
            if (!pattern) return { ok: false, error: "Pattern is required" };

            const isWindows = process.platform === "win32";
            // Extract extension/name from glob for native search
            const cleanPattern = pattern.replace(/\*/g, "").replace(/\//g, "");

            // Try fd → find/dir (cross-platform)
            const searchCmds = isWindows
                ? [
                    `fd --type f "${cleanPattern}" "${searchPath}" --max-results ${MAX_RESULTS}`,
                    `dir /s /b "${searchPath}\\*${cleanPattern}*"`,
                ]
                : [
                    `fd --type f "${cleanPattern}" "${searchPath}" --max-results ${MAX_RESULTS}`,
                    `find "${searchPath}" -type f -name "*${cleanPattern}*" | head -n ${MAX_RESULTS}`,
                ];

            let output = "";
            let success = false;

            for (const cmd of searchCmds) {
                try {
                    const { stdout } = await execAsync(cmd, {
                        cwd: projectRoot,
                        timeout: 15_000,
                    });
                    output = stdout.trim();
                    success = true;
                    break;
                } catch (err: any) {
                    // Exit codes 1/2 = no matches or command not found, try next
                    if (err.code === 1 || err.code === 2 || err.stderr?.includes("File Not Found")) {
                        output = "";
                        success = true;
                        break;
                    }
                    // Try next command
                }
            }

            if (!success) {
                return {
                    ok: false,
                    error: "No file search tool available (install 'fd' or use a Unix system with 'find').",
                    usage: { durationMs: Date.now() - start },
                };
            }

            // Make paths relative on Windows
            if (isWindows && output) {
                output = output
                    .split("\n")
                    .map(p => p.replace(projectRoot + "\\", "").replace(/\\/g, "/"))
                    .join("\n");
            }

            // Truncate long output
            if (output.length > 20_000) {
                const lines = output.split("\n");
                output = lines.slice(0, 500).join("\n") +
                    `\n\n... [${lines.length - 500} more files, showing first 500] ...`;
            }

            const matchCount = output ? output.split("\n").filter(l => l.trim()).length : 0;

            return {
                ok: true,
                output: output || "No matching files found.",
                usage: {
                    durationMs: Date.now() - start,
                    tokens: Math.ceil((output || "").length / 4),
                },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Glob failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
