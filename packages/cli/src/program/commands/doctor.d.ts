/**
 * Command: doctor — System diagnostics and health check.
 *
 * Validates:
 * - Config file presence & validity
 * - Workspace directories
 * - Memory stores
 * - LLM provider connectivity
 * - Ollama availability (if configured)
 * - Skills loading
 */
import { Command } from "commander";
export declare function registerDoctorCommand(program: Command): void;
