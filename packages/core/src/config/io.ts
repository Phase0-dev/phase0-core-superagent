/**
 * Config load/save: read JSON from config path, apply defaults, validate;
 * write back on new-project, link-project, or UI save.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createDefaultConfig, resolveConfigPath, resolveStateDir } from "./paths.js";
import { DEFAULT_CONFIG, type PhaseZeroConfig } from "./schema.js";

export type { PhaseZeroConfig } from "./schema.js";

/** Load config from path. Creates state dir and default config file if missing. */
export async function loadConfig(configPath?: string): Promise<PhaseZeroConfig> {
  const globalPath = resolveConfigPath({});
  const pathToUse = configPath ?? globalPath;
  const stateDir = resolveStateDir();
  try {
    await fs.mkdir(stateDir, { recursive: true });
  } catch {
    // ignore
  }

  const readParsedOrNull = async (p: string) => {
    try {
      const raw = await fs.readFile(p, "utf-8");
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === "object") ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  const globalParsed = await readParsedOrNull(globalPath) || {};
  const localParsed = (pathToUse !== globalPath) ? (await readParsedOrNull(pathToUse) || {}) : {};

  const o: Record<string, unknown> = { ...globalParsed, ...localParsed };

  // Deep merge LLM and skillsEnabled
  if (globalParsed.llm || localParsed.llm) {
    o.llm = { ...(globalParsed.llm as object || {}), ...(localParsed.llm as object || {}) };
  }
  if (globalParsed.skillsEnabled || localParsed.skillsEnabled) {
    o.skillsEnabled = { ...(globalParsed.skillsEnabled as object || {}), ...(localParsed.skillsEnabled as object || {}) };
  }

  const configDir = path.dirname(pathToUse);
  const derivedProjectRoot = configDir === stateDir ? undefined : configDir;

  const merged: PhaseZeroConfig = {
    projectRoot: typeof o.projectRoot === "string" ? o.projectRoot : (derivedProjectRoot ?? DEFAULT_CONFIG.projectRoot),
    projectName: typeof o.projectName === "string" ? o.projectName : DEFAULT_CONFIG.projectName,
    githubRepo: typeof o.githubRepo === "string" ? o.githubRepo : DEFAULT_CONFIG.githubRepo,
    agentPowerLevel:
      o.agentPowerLevel === "low" || o.agentPowerLevel === "medium" || o.agentPowerLevel === "high"
        ? o.agentPowerLevel
        : DEFAULT_CONFIG.agentPowerLevel,
    skillsEnabled:
      o.skillsEnabled && typeof o.skillsEnabled === "object" && !Array.isArray(o.skillsEnabled)
        ? (o.skillsEnabled as Record<string, boolean>)
        : { ...DEFAULT_CONFIG.skillsEnabled },
    contextSize: typeof o.contextSize === "number" && o.contextSize > 0 ? o.contextSize : DEFAULT_CONFIG.contextSize,
    bootstrapMaxChars:
      typeof o.bootstrapMaxChars === "number" && o.bootstrapMaxChars > 0
        ? o.bootstrapMaxChars
        : DEFAULT_CONFIG.bootstrapMaxChars,
    bootstrapTotalMaxChars:
      typeof o.bootstrapTotalMaxChars === "number" && o.bootstrapTotalMaxChars > 0
        ? o.bootstrapTotalMaxChars
        : DEFAULT_CONFIG.bootstrapTotalMaxChars,
    maxLoopSteps:
      typeof o.maxLoopSteps === "number" && o.maxLoopSteps > 0 ? o.maxLoopSteps : DEFAULT_CONFIG.maxLoopSteps,
    sessionHistoryTurns:
      typeof o.sessionHistoryTurns === "number" && o.sessionHistoryTurns >= 0
        ? o.sessionHistoryTurns
        : DEFAULT_CONFIG.sessionHistoryTurns,
    runTimeoutMs:
      typeof o.runTimeoutMs === "number" && o.runTimeoutMs >= 0 ? o.runTimeoutMs : DEFAULT_CONFIG.runTimeoutMs,
    stepTimeoutMs:
      typeof o.stepTimeoutMs === "number" && o.stepTimeoutMs >= 0 ? o.stepTimeoutMs : DEFAULT_CONFIG.stepTimeoutMs,
    maxPromptChars:
      typeof o.maxPromptChars === "number" && o.maxPromptChars > 0 ? o.maxPromptChars : DEFAULT_CONFIG.maxPromptChars,
    maxTokenBudget:
      typeof o.maxTokenBudget === "number" && o.maxTokenBudget >= 0 ? o.maxTokenBudget : DEFAULT_CONFIG.maxTokenBudget,
    server: {
      port:
        typeof (o.server as Record<string, unknown>)?.port === "number"
          ? (o.server as { port: number }).port
          : DEFAULT_CONFIG.server.port,
    },
    llm:
      o.llm && typeof o.llm === "object"
        ? {
          provider: typeof (o.llm as any).provider === "string" ? (o.llm as any).provider : "openai",
          baseUrl: typeof (o.llm as any).baseUrl === "string" ? (o.llm as any).baseUrl : undefined,
          apiKey: typeof (o.llm as any).apiKey === "string" ? (o.llm as any).apiKey : undefined,
          model: typeof (o.llm as any).model === "string" ? (o.llm as any).model : undefined,
          timeoutMs: typeof (o.llm as any).timeoutMs === "number" ? (o.llm as any).timeoutMs : undefined,
        }
        : DEFAULT_CONFIG.llm,
  };
  return merged;
}

/** Write config to path. Ensures parent directory exists. */
export async function writeConfig(configPath: string, config: PhaseZeroConfig): Promise<void> {
  const dir = path.dirname(configPath);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), "utf-8");
}

// ─── Two-Scope Config.md Loading ─────────────────────────────────────────────

import {
  resolveGlobalConfigMd,
  resolveProjectConfigMd,
  resolveGlobalAgentsDir,
  resolveProjectAgentsDir,
} from "./paths.js";

/** Read a file if it exists, return null otherwise. */
async function readFileOrNull(filePath: string): Promise<string | null> {
  try {
    const content = await fs.readFile(filePath, "utf-8");
    return content.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Load config.md from both scopes.
 * Global = identity (how PhaseZero thinks).
 * Project = intelligence (what PhaseZero knows).
 */
export async function loadConfigMd(projectRoot?: string): Promise<{
  global: string | null;
  project: string | null;
}> {
  const global = await readFileOrNull(resolveGlobalConfigMd());
  const project = projectRoot
    ? await readFileOrNull(resolveProjectConfigMd(projectRoot))
    : null;
  return { global, project };
}

/** Agent definition loaded from agents/ directory. */
export interface AgentDefinition {
  /** Agent ID derived from directory name. */
  id: string;
  /** Scope: global or project. */
  scope: "global" | "project";
  /** Content of agent.md (instructions for the agent). */
  content: string;
  /** Path to the agent directory. */
  dirPath: string;
}

/** Scan an agents/ directory for agent definitions (each subdirectory with agent.md). */
async function scanAgentsDir(
  agentsDir: string,
  scope: "global" | "project",
): Promise<AgentDefinition[]> {
  const agents: AgentDefinition[] = [];
  try {
    const entries = await fs.readdir(agentsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const agentDir = path.join(agentsDir, entry.name);
      const agentMdPath = path.join(agentDir, "agent.md");
      const content = await readFileOrNull(agentMdPath);
      if (content) {
        agents.push({
          id: entry.name,
          scope,
          content,
          dirPath: agentDir,
        });
      }
    }
  } catch {
    // Directory doesn't exist — not an error
  }
  return agents;
}

/**
 * Load agent definitions from both scopes.
 * Project agents override global agents with the same ID.
 */
export async function loadAgentFiles(projectRoot?: string): Promise<AgentDefinition[]> {
  const globalAgents = await scanAgentsDir(resolveGlobalAgentsDir(), "global");

  let projectAgents: AgentDefinition[] = [];
  if (projectRoot) {
    projectAgents = await scanAgentsDir(resolveProjectAgentsDir(projectRoot), "project");
  }

  // Merge: project overrides global by ID
  const map = new Map<string, AgentDefinition>();
  for (const a of globalAgents) map.set(a.id, a);
  for (const a of projectAgents) map.set(a.id, a);

  return Array.from(map.values());
}
