/**
 * CLI Help Formatting & Banner.
 */
import { Command } from "commander";
import type { ProgramContext } from "./context.js";
export declare function getBanner(version: string): string;
export declare function configureHelp(program: Command, ctx: ProgramContext): void;
