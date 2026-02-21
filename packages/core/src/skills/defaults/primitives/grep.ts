import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export class FileGrepSkill extends Skill {
    get id() { return "file_grep"; }
    get name() { return "File Grep"; }
    get description() { return "Search for a regex pattern in files using ripgrep, git grep, or grep."; }
    get schema() {
        return {
            type: "object",
            properties: {
                pattern: { type: "string", description: "Regex pattern to search for." },
                path: { type: "string", description: "Target directory or file path relative to root." }
            },
            required: ["pattern"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const pattern = options?.pattern as string;
            const targetPath = options?.path as string || ".";
            if (!pattern) throw new Error("Pattern is required");

            // Try rg, then git grep, then grep
            const searchCmds = [
                `rg -n "${pattern.replace(/"/g, '\\"')}" "${targetPath}"`,
                `git grep -n -e "${pattern.replace(/"/g, '\\"')}" -- "${targetPath}"`,
                `grep -rn "${pattern.replace(/"/g, '\\"')}" "${targetPath}"`
            ];

            let lastError: Error | null = null;
            let output = "";
            let success = false;

            for (const cmd of searchCmds) {
                try {
                    const { stdout } = await execAsync(cmd, { cwd: projectRoot, timeout: 15000 });
                    output = stdout;
                    success = true;
                    break;
                } catch (err: any) {
                    if (err.code === 1 && !err.stderr) {
                        // grep/rg return 1 if no matches found
                        output = "No matches found.";
                        success = true;
                        break;
                    }
                    lastError = err;
                }
            }

            if (!success && lastError) {
                throw lastError;
            }

            if (output.length > 20000) {
                output = output.slice(0, 20000) + "\n...[truncated due to length]...";
            }

            return {
                ok: true,
                output: output.trim() || "No matches found.",
                usage: { durationMs: Date.now() - start, tokens: Math.ceil(output.length / 4) }
            };
        } catch (err) {
            return {
                ok: false,
                error: `Grep failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
