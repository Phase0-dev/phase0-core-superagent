/**
 * Commands: start / link-project
 */
import { Command } from "commander";
// @ts-ignore
import chalk from "chalk";
import path from "node:path";
import { loadConfig, writeConfig, resolveConfigPath } from "@phasezero/core";
import { startServer } from "@phasezero/server";

export function registerServerCommands(program: Command) {
    // start
    program
        .command("start")
        .description("Start the local dashboard")
        .option("-d, --dir <path>", "Project directory (default: cwd or INIT_CWD)")
        .option("-p, --port <number>", "Override port")
        .action(async (opts: any) => {
            const baseDir = process.env.INIT_CWD || process.cwd();
            const projectRoot = opts.dir ? path.resolve(baseDir, opts.dir) : path.resolve(baseDir);
            const configPath = resolveConfigPath({ projectRoot });
            const config = await loadConfig(configPath);
            const port = opts.port ? parseInt(opts.port, 10) : config.server?.port ?? 38789;
            await startServer({ ...config, server: { port }, projectRoot });
        });

    // link-project
    program
        .command("link-project")
        .description("Link current (or given) directory as the active project")
        .option("-d, --dir <path>", "Project directory to link (default: cwd)")
        .action(async (opts: { dir?: string }) => {
            const dir = opts.dir ? path.resolve(opts.dir) : process.cwd();
            const configPath = resolveConfigPath({ projectRoot: dir });
            const config = await loadConfig(configPath);
            const updated = { ...config, projectRoot: dir, projectName: config.projectName ?? "" };
            await writeConfig(configPath, updated);
            console.log(chalk.green(`Project linked: ${dir}`));
        });
}
