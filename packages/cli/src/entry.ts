#!/usr/bin/env node
/**
 * PhaseZero CLI entry point.
 * Bootstrap and delegate to the modular Commander program.
 */
import process from "node:process";
import chalk from "chalk";
import { buildProgram } from "./program/index.js";

process.title = "phasezero";

const program = buildProgram();

program.parseAsync(process.argv).catch((err) => {
  console.error(`\n${chalk.red.bold("Fatal Error:")} ${err instanceof Error ? err.message : err}`);
  if (process.argv.includes("--verbose")) {
    console.error(err);
  }
  process.exit(1);
});

if (!process.argv.slice(2).length) {
  // Default to interactive console per spec ("On startup, render...")
  program.parseAsync([...process.argv, "open-console"]);
}
