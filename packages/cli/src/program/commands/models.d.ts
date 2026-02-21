/**
 * Command: models — Manage LLM providers and models.
 *
 * Sub-commands:
 *   models list        — Show configured and available providers
 *   models test        — Test the current provider connection
 *   models discover    — Auto-discover models on Ollama/vLLM
 *   models set <id>    — Switch the active provider
 */
import { Command } from "commander";
export declare function registerModelsCommands(program: Command): void;
