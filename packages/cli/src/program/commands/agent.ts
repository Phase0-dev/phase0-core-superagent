/**
 * Command: run
 */
import { Command } from "commander";
import path from "node:path";
// @ts-ignore
import inquirer from "inquirer";
// @ts-ignore
import chalk from "chalk";
// @ts-ignore
import ora from "ora";
import { createAgent, loadConfig, resolveConfigPath } from "@phasezero/core";
import type { ExecutionTier } from "@phasezero/core";

export function registerAgentCommands(program: Command) {
    program
        .command("run [prompt]")
        .description("Run the agent (tiered routing: direct/lightweight/full)")
        .option("-d, --dir <path>", "Project directory (default: from config)")
        .option("-s, --session <id>", "Session ID")
        .option("--tier <0|1|2>", "Force execution tier (0=direct, 1=lightweight, 2=full)")
        .option("--verbose", "Show detailed tool call logs")
        .action(async (prompt: string, opts: any) => {
            let finalPrompt = prompt;
            if (!finalPrompt) {
                const answers = await inquirer.prompt([
                    { type: "input", name: "p", message: chalk.blue("What would you like me to do?") }
                ]);
                finalPrompt = answers.p;
            }

            const baseDir = process.env.INIT_CWD || process.cwd();
            const projectRoot = opts.dir ? path.resolve(baseDir, opts.dir) : path.resolve(baseDir);
            const configPath = resolveConfigPath({ projectRoot });
            const config = await loadConfig(configPath);
            const agent = createAgent(projectRoot, config);
            const spinner = ora(chalk.cyan("PhaseZero is thinking...")).start();

            try {
                const rawTier = opts.tier !== undefined ? parseInt(opts.tier, 10) : undefined;
                const forceTier: ExecutionTier | undefined =
                    rawTier != null && rawTier >= 0 && rawTier <= 2 ? (rawTier as ExecutionTier) : undefined;
                const result = await agent.run(finalPrompt, {
                    sessionId: opts.session,
                    forceTier,
                });

                spinner.stop();
                if (result.ok) {
                    console.log(chalk.green("\n--- Agent Response ---"));
                    console.log(result.output);
                } else {
                    console.log(chalk.red(`\nError: ${result.error}`));
                }
            } catch (err) {
                spinner.fail(`Failed: ${err}`);
            }
        });
}
