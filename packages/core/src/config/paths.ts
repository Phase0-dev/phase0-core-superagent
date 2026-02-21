/**
 * Config paths: state dir (~/.phasezero or PHASEZERO_HOME), config file path,
 * and project root resolution. Single source of truth for where config lives.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PhaseZeroConfig } from "./schema.js";
import { DEFAULT_CONFIG } from "./schema.js";

const STATE_DIRNAME = ".phasezero";
const CONFIG_FILENAME = "phasezero.json";

function getHomeDir(): string {
  const home = process.env.PHASEZERO_HOME ?? process.env.HOME ?? os.homedir();
  if (!home) throw new Error("Could not resolve home directory");
  return path.resolve(home);
}

/** State directory for global mutable data (config, caches). Default: ~/.phasezero */
export function resolveStateDir(): string {
  const override = process.env.PHASEZERO_STATE_DIR?.trim();
  if (override) return path.resolve(override);
  return path.join(getHomeDir(), STATE_DIRNAME);
}

/** Path to the main config file. When projectRoot is set, use project-local phasezero.json. */
export function resolveConfigPath(opts: { projectRoot?: string }): string {
  if (opts.projectRoot) {
    return path.join(path.resolve(opts.projectRoot), CONFIG_FILENAME);
  }
  return path.join(resolveStateDir(), CONFIG_FILENAME);
}

// ─── Two-Scope Path Resolvers ────────────────────────────────────────────────

/** Global config.md: ~/.phasezero/config.md */
export function resolveGlobalConfigMd(): string {
  return path.join(resolveStateDir(), "config.md");
}

/** Project config.md: projectRoot/.phasezero/config.md */
export function resolveProjectConfigMd(projectRoot: string): string {
  return path.join(path.resolve(projectRoot), ".phasezero", "config.md");
}

/** Global agents dir: ~/.phasezero/agents/ */
export function resolveGlobalAgentsDir(): string {
  return path.join(resolveStateDir(), "agents");
}

/** Project agents dir: projectRoot/.phasezero/agents/ */
export function resolveProjectAgentsDir(projectRoot: string): string {
  return path.join(path.resolve(projectRoot), ".phasezero", "agents");
}

/** Global skills dir: ~/.phasezero/skills/ */
export function resolveGlobalSkillsDir(): string {
  return path.join(resolveStateDir(), "skills");
}

/** Project skills dir: projectRoot/.phasezero/skills/ */
export function resolveProjectSkillsDir(projectRoot: string): string {
  return path.join(path.resolve(projectRoot), ".phasezero", "skills");
}

/** Global .phasezero dir: ~/.phasezero/ */
export function resolveGlobalPhaseZeroDir(): string {
  return resolveStateDir();
}

/** Project .phasezero dir: projectRoot/.phasezero/ */
export function resolveProjectPhaseZeroDir(projectRoot: string): string {
  return path.join(path.resolve(projectRoot), ".phasezero");
}

/** Create default config object for a given project root. */
export function createDefaultConfig(projectRoot: string, existing?: Partial<PhaseZeroConfig>): PhaseZeroConfig {
  return {
    projectRoot,
    projectName: existing?.projectName ?? "",
    githubRepo: existing?.githubRepo ?? "",
    agentPowerLevel: existing?.agentPowerLevel ?? "medium",
    skillsEnabled: existing?.skillsEnabled ?? {},
    contextSize: existing?.contextSize ?? DEFAULT_CONFIG.contextSize,
    bootstrapMaxChars: existing?.bootstrapMaxChars ?? DEFAULT_CONFIG.bootstrapMaxChars,
    bootstrapTotalMaxChars: existing?.bootstrapTotalMaxChars ?? DEFAULT_CONFIG.bootstrapTotalMaxChars,
    maxLoopSteps: existing?.maxLoopSteps ?? DEFAULT_CONFIG.maxLoopSteps,
    sessionHistoryTurns: existing?.sessionHistoryTurns ?? DEFAULT_CONFIG.sessionHistoryTurns,
    runTimeoutMs: existing?.runTimeoutMs ?? DEFAULT_CONFIG.runTimeoutMs,
    stepTimeoutMs: existing?.stepTimeoutMs ?? DEFAULT_CONFIG.stepTimeoutMs,
    maxPromptChars: existing?.maxPromptChars ?? DEFAULT_CONFIG.maxPromptChars,
    maxTokenBudget: existing?.maxTokenBudget ?? DEFAULT_CONFIG.maxTokenBudget,
    server: {
      port: existing?.server?.port ?? DEFAULT_CONFIG.server.port,
    },
    llm: existing?.llm ?? DEFAULT_CONFIG.llm,
  };
}
