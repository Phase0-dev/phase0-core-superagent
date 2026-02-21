/**
 * Command: config — View and set configuration values.
 *
 * Supports dotted keys for nested access (e.g. llm.provider, server.port).
 */
import { Command } from "commander";
// @ts-ignore
import chalk from "chalk";
import { loadConfig, writeConfig, resolveConfigPath } from "@phasezero/core";

function deepGet(obj: any, key: string): unknown {
    const parts = key.split(".");
    let current = obj;
    for (const part of parts) {
        if (current == null || typeof current !== "object") return undefined;
        current = current[part];
    }
    return current;
}

function deepSet(obj: any, key: string, value: unknown): void {
    const parts = key.split(".");
    let current = obj;
    for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i];
        if (current[part] == null || typeof current[part] !== "object") {
            current[part] = {};
        }
        current = current[part];
    }
    current[parts[parts.length - 1]] = value;
}

function parseValue(raw: string): unknown {
    // boolean
    if (raw === "true") return true;
    if (raw === "false") return false;
    // number
    const num = Number(raw);
    if (!isNaN(num) && raw.trim() !== "") return num;
    // string
    return raw;
}

export function registerConfigCommands(program: Command) {
    const configCmd = program.command("config").description("Manage configuration");

    configCmd
        .command("get [key]")
        .description("Get config value (supports dotted keys like llm.provider)")
        .action(async (key: string) => {
            const config = await loadConfig();
            if (key) {
                const val = deepGet(config, key);
                if (val === undefined) {
                    console.log(chalk.yellow(`Key not found: ${key}`));
                    console.log(chalk.gray("Available top-level keys:"));
                    Object.keys(config as any).forEach((k) => {
                        console.log(chalk.gray(`  ${k}`));
                    });
                } else if (typeof val === "object") {
                    console.log(JSON.stringify(val, null, 2));
                } else {
                    console.log(val);
                }
            } else {
                console.log(JSON.stringify(config, null, 2));
            }
        });

    configCmd
        .command("set <key> <value>")
        .description("Set a config value (supports dotted keys like llm.model)")
        .action(async (key: string, value: string) => {
            const configPath = resolveConfigPath({});
            const config = await loadConfig(configPath);
            const parsed = parseValue(value);
            deepSet(config, key, parsed);
            await writeConfig(configPath, config);
            console.log(chalk.green(`\n✓ Updated ${chalk.bold(key)} → ${chalk.cyan(String(parsed))}\n`));
        });

    configCmd
        .command("path")
        .description("Show config file path")
        .action(() => {
            const configPath = resolveConfigPath({});
            console.log(configPath);
        });

    configCmd
        .command("reset")
        .description("Reset config to defaults")
        .option("-d, --dir <path>", "Project directory")
        .action(async (opts: any) => {
            const dir = opts.dir ? require("node:path").resolve(opts.dir) : process.cwd();
            const { createDefaultConfig } = await import("@phasezero/core");
            const configPath = resolveConfigPath({ projectRoot: dir });
            const defaultConf = createDefaultConfig(dir, {});
            await writeConfig(configPath, defaultConf);
            console.log(chalk.green(`\n✓ Config reset to defaults at: ${configPath}\n`));
        });
}
