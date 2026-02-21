import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export class BashExecSkill extends Skill {
    get id() { return "bash_exec"; }
    get name() { return "Bash Execution"; }
    get description() { return "Execute a shell command. Automatically kills process after timeout."; }
    get schema() {
        return {
            type: "object",
            properties: {
                command: { type: "string", description: "The shell command to execute." },
                cwd: { type: "string", description: "Optional working directory relative to project root." }
            },
            required: ["command"]
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const command = options?.command as string;
            if (!command) throw new Error("Command is required");

            // Basic safety checking
            if (command.includes("rm -rf /") || command.includes("mkfs")) {
                throw new Error("Command rejected by safety filter");
            }

            const cwd = options?.cwd ? `${projectRoot}/${options.cwd}` : projectRoot;

            const { stdout, stderr } = await execAsync(command, { cwd, timeout: 30000 });

            let output = "";
            if (stdout) output += `STDOUT:\n${stdout}\n`;
            if (stderr) output += `STDERR:\n${stderr}\n`;

            if (output.length > 10000) {
                output = output.slice(0, 5000) + "\n...[truncated]...\n" + output.slice(-5000);
            }

            return {
                ok: true,
                output: output.trim() || "Command executed successfully (no output)",
                usage: { durationMs: Date.now() - start, tokens: Math.ceil(output.length / 4) }
            };
        } catch (err) {
            return {
                ok: false,
                error: `Command failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start }
            };
        }
    }
}
