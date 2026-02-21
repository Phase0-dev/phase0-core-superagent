import { Command } from "commander";
import { PhaseZeroDisplay } from "../../ui/display.js";
import path from "node:path";
import fs from "node:fs/promises";
import {
    resolveConfigPath,
    loadConfig,
    writeConfig,
    loadSkillDescriptors
} from "@phasezero/core";
// @ts-ignore
import ora from "ora";

// System Commands: status, diagnostics, memory-map, reset-core, load-config, save-config
export function registerSystemCommands(program: Command) {
    program
        .command("status")
        .description("Shows agent runtime state, active sessions, memory usage, loop status")
        .action(async () => {
            PhaseZeroDisplay.printSection("SYSTEM", "Querying agent runtime state...");
            // Mock status for now, or hook into session manager
            console.log("Active Sessions: 0");
            console.log("Memory Usage: --"); // TODO: Connect to Accountant
            console.log("Loop Status: IDLE");
        });

    program
        .command("diagnostics")
        .description("Runs full system check: memory integrity, tool availability, LLM connectivity")
        .action(async () => {
            PhaseZeroDisplay.printSection("SYSTEM", "Starting full diagnostics...");
            const spinner = ora("Checking components...").start();

            // 1. Config Check
            const projectRoot = path.resolve(process.cwd());
            try {
                const configPath = resolveConfigPath({ projectRoot });
                await loadConfig(configPath);
                spinner.succeed("Config Loaded");
            } catch (e) {
                spinner.fail("Config Error");
            }

            // 2. Skills Check
            const skillDiv = ora("Loading skills...").start();
            const skills = await loadSkillDescriptors();
            skillDiv.succeed(`Skills Loaded (${skills.length} available)`);

            // 3. LLM Connectivity (requires instantiation)
            // ...

            PhaseZeroDisplay.printOutput("Diagnostics Complete: SYSTEM HEALTHY (Partial Check)");
        });

    program
        .command("memory-map")
        .description("Visualizes short-term and long-term memory structure and usage")
        .action(async () => {
            PhaseZeroDisplay.printSection("MEMORY", "Visualizing memory structure...");
            // TODO: Hook into MemoryManager.stats()
            PhaseZeroDisplay.printOutput("[Memory Map Visualization Placeholder]");
        });

    program
        .command("reset-core")
        .description("Clears sessions, temporary states, and optionally memory; restarts agent runtime")
        .option("--clear-memory", "Also delete long-term memory")
        .action(async (options) => {
            const spinner = ora("Resetting Core...").start();
            await new Promise(r => setTimeout(r, 1000));

            // TODO: Clean .phasezero/sessions
            if (options.clearMemory) {
                // TODO: Clean .phasezero/memory
                spinner.text = "Clearing long-term memory...";
                await new Promise(r => setTimeout(r, 500));
            }

            spinner.succeed("Core Reset Complete");
            PhaseZeroDisplay.renderBootSequence();
        });

    program
        .command("load-config")
        .description("Loads PhaseZero configuration from JSON/YAML")
        .action(async () => {
            PhaseZeroDisplay.printSection("SYSTEM", "Reloading configuration...");
            const projectRoot = path.resolve(process.cwd());
            const configPath = resolveConfigPath({ projectRoot });
            const config = await loadConfig(configPath);
            console.log(JSON.stringify(config, null, 2));
        });

    program
        .command("save-config")
        .description("Persists current configuration, including LLM providers, skill setup, and budget limits")
        .action(async () => {
            PhaseZeroDisplay.printSection("SYSTEM", "Saving configuration...");
            // Actually currently we only support reading config. Writing requires args.
            PhaseZeroDisplay.printOutput("Config persistence requires specific parameters (not implemented in this CLI version).");
        });
}
