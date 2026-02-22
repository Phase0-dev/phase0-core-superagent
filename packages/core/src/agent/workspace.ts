/**
 * Agent workspace bootstrap: strict two-scope containment model.
 *
 * All PhaseZero files live inside:
 *   Global:  ~/.phasezero/  (identity — universal behavior)
 *   Project: ./.phasezero/  (intelligence — repo-specific)
 *
 * No PhaseZero files may exist in the project root.
 * No files may be empty.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  resolveGlobalPhaseZeroDir,
  resolveProjectPhaseZeroDir,
} from "../config/paths.js";
import {
  GLOBAL_TEMPLATES,
  PROJECT_TEMPLATES,
  RUNTIME_TEMPLATES,
  loadSkillTemplates,
} from "./templates.js";

const WORKSPACE_STATE_FILENAME = "workspace-state.json";
const WORKSPACE_STATE_VERSION = 1;

type WorkspaceOnboardingState = {
  version: typeof WORKSPACE_STATE_VERSION;
  initializedAt?: string;
};

function resolveWorkspaceStatePath(dir: string): string {
  return path.join(dir, ".phasezero", WORKSPACE_STATE_FILENAME);
}

async function readWorkspaceOnboardingState(statePath: string): Promise<WorkspaceOnboardingState> {
  try {
    const raw = await fs.readFile(statePath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return { version: WORKSPACE_STATE_VERSION };
    }
    return {
      version: WORKSPACE_STATE_VERSION,
      initializedAt: typeof parsed.initializedAt === "string" ? parsed.initializedAt : undefined,
    };
  } catch (err) {
    const anyErr = err as { code?: string };
    if (anyErr.code !== "ENOENT") throw err;
    return { version: WORKSPACE_STATE_VERSION };
  }
}

async function writeWorkspaceOnboardingState(
  statePath: string,
  state: WorkspaceOnboardingState,
): Promise<void> {
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  const payload = `${JSON.stringify(state, null, 2)}\n`;
  const tmpPath = `${statePath}.tmp-${process.pid}-${Date.now().toString(36)}`;
  try {
    await fs.writeFile(tmpPath, payload, { encoding: "utf-8" });
    await fs.rename(tmpPath, statePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => { });
    throw err;
  }
}

async function writeFileIfMissing(filePath: string, content: string): Promise<boolean> {
  try {
    await fs.writeFile(filePath, content, { encoding: "utf-8", flag: "wx" });
    return true;
  } catch (err) {
    const anyErr = err as { code?: string };
    if (anyErr.code !== "EEXIST") throw err;
    return false;
  }
}

export type EnsureAgentWorkspaceResult = {
  dir: string;
  phasezeroDir: string;
};

/**
 * Ensure the project .phasezero/ directory exists with all required files.
 * Creates: config.md, AGENTS.md, IDENTITY.md, TOOLS.md, HEARTBEAT.md,
 *          USER.md, BOOTSTRAP.md, skills/, agents/
 * All files inside .phasezero/ — nothing in project root.
 */
export async function ensureAgentWorkspace(params?: {
  dir?: string;
  ensureBootstrapFiles?: boolean;
}): Promise<EnsureAgentWorkspaceResult> {
  const rawDir = params?.dir?.trim() ? params.dir.trim() : process.cwd();
  const dir = path.resolve(rawDir);
  const phasezeroDir = resolveProjectPhaseZeroDir(dir);

  // Create directory structure
  await fs.mkdir(path.join(phasezeroDir, "skills"), { recursive: true });
  await fs.mkdir(path.join(phasezeroDir, "agents"), { recursive: true });

  // Create all project-scope files (only if missing)
  if (params?.ensureBootstrapFiles !== false) {
    // 1. Core templates
    for (const [filename, content] of Object.entries(PROJECT_TEMPLATES)) {
      await writeFileIfMissing(path.join(phasezeroDir, filename), content);
    }

    // 2. Runtime files
    for (const [filename, content] of Object.entries(RUNTIME_TEMPLATES)) {
      const fullPath = path.join(phasezeroDir, filename);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await writeFileIfMissing(fullPath, content);
    }

    // 3. Core skills (loaded from .md files on disk, not string constants)
    const skillTemplates = await loadSkillTemplates();
    for (const [filename, content] of Object.entries(skillTemplates)) {
      const fullPath = path.join(phasezeroDir, filename);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await writeFileIfMissing(fullPath, content);
    }
  }

  // Track workspace state
  const statePath = resolveWorkspaceStatePath(dir);
  const state = await readWorkspaceOnboardingState(statePath);
  if (!state.initializedAt) {
    state.initializedAt = new Date().toISOString();
    await writeWorkspaceOnboardingState(statePath, state);
  }

  return { dir, phasezeroDir };
}

/**
 * Ensure global ~/.phasezero/ directory exists with all required files.
 * Creates: config.md, AGENTS.md, IDENTITY.md, TOOLS.md, skills/, agents/
 * Global files contain meaningful defaults — never empty.
 */
export async function ensureGlobalPhaseZero(): Promise<{
  globalDir: string;
}> {
  const globalDir = resolveGlobalPhaseZeroDir();

  // Create directory structure
  await fs.mkdir(path.join(globalDir, "skills"), { recursive: true });
  await fs.mkdir(path.join(globalDir, "agents"), { recursive: true });

  // Create all global-scope files (only if missing)
  // 1. Core templates
  for (const [filename, content] of Object.entries(GLOBAL_TEMPLATES)) {
    await writeFileIfMissing(path.join(globalDir, filename), content);
  }

  // 2. Runtime files
  for (const [filename, content] of Object.entries(RUNTIME_TEMPLATES)) {
    const fullPath = path.join(globalDir, filename);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await writeFileIfMissing(fullPath, content);
  }

  // 3. Core skills (loaded from .md files on disk, not string constants)
  const skillTemplates = await loadSkillTemplates();
  for (const [filename, content] of Object.entries(skillTemplates)) {
    const fullPath = path.join(globalDir, filename);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await writeFileIfMissing(fullPath, content);
  }

  return { globalDir };
}

export async function isWorkspaceOnboardingCompleted(dir: string): Promise<boolean> {
  const statePath = resolveWorkspaceStatePath(path.resolve(dir));
  const state = await readWorkspaceOnboardingState(statePath);
  return typeof state.initializedAt === "string" && state.initializedAt.trim().length > 0;
}

/** Mark workspace as initialized. */
export async function markWorkspaceOnboardingComplete(dir: string): Promise<void> {
  const statePath = resolveWorkspaceStatePath(path.resolve(dir));
  const state = await readWorkspaceOnboardingState(statePath);
  state.initializedAt = new Date().toISOString();
  await writeWorkspaceOnboardingState(statePath, state);
}
