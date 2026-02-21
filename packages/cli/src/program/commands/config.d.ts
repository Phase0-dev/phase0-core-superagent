/**
 * Command: config — View and set configuration values.
 *
 * Supports dotted keys for nested access (e.g. llm.provider, server.port).
 */
import { Command } from "commander";
export declare function registerConfigCommands(program: Command): void;
