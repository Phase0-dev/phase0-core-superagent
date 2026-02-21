/**
 * Command: setup — Full interactive project initialization wizard.
 *
 * Inspired by OpenClaw's onboarding flow:
 * - Interactive, step-by-step project + LLM provider configuration
 * - Ollama auto-discovery & model listing
 * - Non-interactive mode for CI/scripting
 * - Validation, defaults, and clear error handling
 */
import { Command } from "commander";
export declare function registerSetupCommand(program: Command): void;
