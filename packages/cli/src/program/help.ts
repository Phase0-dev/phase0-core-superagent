/**
 * CLI Help Formatting & Banner.
 * Enforces stricter visual style for help text.
 */
import { Command } from "commander";
import chalk from "chalk";
import type { ProgramContext } from "./context.js";
import { PhaseZeroDisplay } from "../ui/display.js";

export function getBanner(version: string): string {
  return PhaseZeroDisplay.getBanner();
}

export function configureHelp(program: Command, ctx: ProgramContext) {
  program.configureHelp({
    sortSubcommands: true,
    sortOptions: true,
    commandUsage: (command) => chalk.white.bold(command.usage()),
    subcommandTerm: (cmd) => chalk.white.bold(cmd.name()),
    optionTerm: (opt) => chalk.gray(opt.flags),
  });

  program.addHelpText("beforeAll", getBanner(ctx.version));

  program.addHelpText("afterAll", `
${chalk.white.bold("SYSTEM COMMANDS:")}
  ${chalk.gray("status")}                ${chalk.gray("Show runtime state & memory usage")}
  ${chalk.gray("diagnostics")}           ${chalk.gray("Full system health check")}
  ${chalk.gray("load-config")}           ${chalk.gray("Load configuration from file")}

${chalk.white.bold("BUILD COMMANDS:")}
  ${chalk.gray("generate-code")}         ${chalk.gray("Scaffold code with memory integration")}
  ${chalk.gray("scaffold-project")}      ${chalk.gray("Initialize full project structure")}
  ${chalk.gray("optimize-logic")}        ${chalk.gray("Refactor for token efficiency")}

${chalk.white.bold("ANALYSIS COMMANDS:")}
  ${chalk.gray("analyze-data")}          ${chalk.gray("Inspect datasets/code for patterns")}
  ${chalk.gray("audit")}                 ${chalk.gray("Review agent decisions & logs")}
  ${chalk.gray("risk-assessment")}       ${chalk.gray("Evaluate execution safety")}

${chalk.white.bold("STRATEGY COMMANDS:")}
  ${chalk.gray("plan")}                  ${chalk.gray("Generate hierarchical task plan")}
  ${chalk.gray("decompose")}             ${chalk.gray("Break down large prompts")}
  ${chalk.gray("evaluate-risk")}         ${chalk.gray("Safety check for execution")}

${chalk.white.bold("AUTONOMOUS COMMANDS:")}
  ${chalk.gray("auto-execute")}          ${chalk.gray("Run autonomous task loop")}
  ${chalk.gray("chain-tasks")}           ${chalk.gray("Link multiple prompts")}
  ${chalk.gray("sub-agent-spawn")}       ${chalk.gray("Create scoped sub-agent")}

${chalk.white.bold("UI / DASHBOARD:")}
  ${chalk.gray("open-console")}          ${chalk.gray("Interactive CLI console (REPL)")}
  ${chalk.gray("render-chat")}           ${chalk.gray("Display session history")}

${chalk.white.bold("EXAMPLES:")}
  ${chalk.gray("$ phasezero open-console")}
  ${chalk.gray("$ phasezero auto-execute \"Refactor src/utils.ts\"")}
  ${chalk.gray("$ phasezero diagnostics")}
`);

  // Global Error Handling Formatting
  program.configureOutput({
    writeErr: (str) => process.stderr.write(`${chalk.red.bold("Error:")} ${str}`),
    outputError: (str, write) => write(str),
  });
}
