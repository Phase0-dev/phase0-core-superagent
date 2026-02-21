import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export class FileGlobSkill extends Skill {
    get id() { return "file_glob"; }
    get name() { return "File Glob"; }
    get description() { return "Find files using simple matching."; }
    get schema() {
        return {
            type: "object",
            properties: {
                pattern: { type: "string", description: "Pattern to match (e.g. *.ts or src/components)" },
                path: { type: "string", description: "Directory to search from (relative to project root)." }
            },
            required: ["pattern"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const pattern = options?.pattern as string;
            const searchPath = options?.path as string || ".";
            if (!pattern) throw new Error("Pattern is required");

            // Provide a fast native find lookup
            const isWindows = process.platform === "win32";
            let cmdLine = "";

            if (isWindows) {
                cmdLine = `dir /s /b "${searchPath}\\*${pattern.replace(/\*/g, '')}*"`;
            } else {
                cmdLine = `find "${searchPath}" -type f -name "*${pattern.replace(/\*/g, '')}*" | head -n 1000`;
            }

            try {
                const { stdout } = await execAsync(cmdLine, { cwd: projectRoot, timeout: 15000 });
                let output = stdout.trim();

                // On windows, make paths relative
                if (isWindows && output) {
                    output = output.split('\n').map(p => p.replace(projectRoot + '\\', '')).join('\n');
                }

                if (output.length > 20000) {
                    output = output.slice(0, 20000) + "\n...[truncated, showing first matches only]...";
                }

                return {
                    ok: true,
                    output: output || "No matching files found.",
                    usage: { durationMs: Date.now() - start, tokens: Math.ceil(output.length / 4) }
                };
            } catch (err: any) {
                if (err.code === 1 || err.code === 2 || err.stderr?.includes("File Not Found")) {
                    return { ok: true, output: "No matching files found.", usage: { durationMs: Date.now() - start, tokens: 10 } };
                }
                throw err;
            }
        } catch (err) {
            return {
                ok: false,
                error: `Glob failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
