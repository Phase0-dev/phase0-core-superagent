/**
 * Command: skills
 */
import { Command } from "commander";
// @ts-ignore
import chalk from "chalk";
import { loadSkillDescriptors } from "@phasezero/core";

export function registerSkillsCommands(program: Command) {
    const skillsCmd = program.command("skills").description("Manage agent skills");

    skillsCmd
        .command("list")
        .description("List all available skills and their status")
        .action(async () => {
            const { loadConfig } = await import("@phasezero/core");
            const config = await loadConfig();
            const skills = await loadSkillDescriptors();

            console.log(chalk.bold.cyan("\n⚡ PhaseZero — Agent Skills\n"));

            skills.forEach((s: any) => {
                const isEnabled = config.skillsEnabled[s.id] !== false;
                const status = isEnabled ? chalk.green("● enabled") : chalk.gray("○ disabled");
                console.log(`  ${status.padEnd(18)} ${chalk.bold(s.id.padEnd(15))} ${s.description}`);
            });
            console.log(chalk.gray("\n  Use 'phasezero skills enable/disable <id>' to toggle skills.\n"));
        });

    skillsCmd
        .command("enable <id>")
        .description("Enable a skill")
        .action(async (id: string) => {
            const { loadConfig, writeConfig, resolveConfigPath } = await import("@phasezero/core");
            const configPath = resolveConfigPath({});
            const config = await loadConfig(configPath);

            config.skillsEnabled[id] = true;
            await writeConfig(configPath, config);
            console.log(chalk.green(`\n✓ Skill enabled: ${chalk.bold(id)}\n`));
        });

    skillsCmd
        .command("disable <id>")
        .description("Disable a skill")
        .action(async (id: string) => {
            const { loadConfig, writeConfig, resolveConfigPath } = await import("@phasezero/core");
            const configPath = resolveConfigPath({});
            const config = await loadConfig(configPath);

            config.skillsEnabled[id] = false;
            await writeConfig(configPath, config);
            console.log(chalk.yellow(`\n○ Skill disabled: ${chalk.bold(id)}\n`));
        });
}
