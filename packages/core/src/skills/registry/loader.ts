/**
 * Skill loader: discover skills from core/skills (and optionally extra dirs from config).
 * Returns list of skill ids/names for UI and enabled set from config.
 * External skill dirs can be added via config later (documented in comments).
 */
import type { PhaseZeroConfig } from "../../config/schema.js";
import type { SkillDescriptor } from "./types.js";
import { codeGenerationSkill } from "../defaults/code.js";
import { documentationSkill } from "../defaults/docs.js";
import { githubWorkflowSkill } from "../defaults/github.js";
import { subagentSkill } from "../defaults/agent.js";

import { memoryTools } from "../defaults/memory.js";
import { sessionTools } from "../defaults/session.js";
import { systemDefaultSkills } from "../defaults/system.js";

import { primitiveTools } from "../defaults/primitives/index.js";

import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "../../config/paths.js";
import { fileURLToPath } from "node:url";

const BUILTIN_SKILLS: SkillDescriptor[] = [
  codeGenerationSkill,
  documentationSkill,
  githubWorkflowSkill,
  subagentSkill,
  ...memoryTools,
  ...sessionTools,
  ...systemDefaultSkills,
  ...primitiveTools,
];

// Simple in-memory cache to avoid re-scanning every request
let loadedSkills: SkillDescriptor[] = [];

/** Load external skills from ~/.phasezero/skills/*.js */
async function loadExternalSkills(): Promise<SkillDescriptor[]> {
  const skillsDir = path.join(resolveStateDir(), "skills");
  try {
    const entries = await fs.promises.readdir(skillsDir);
    const jsFiles = entries.filter((f) => f.endsWith(".js"));
    const externals: SkillDescriptor[] = [];

    for (const file of jsFiles) {
      try {
        const fullPath = path.join(skillsDir, file);
        // Dynamic import requires file protocol URL on Windows for absolute paths sometimes,
        // or just absolute path in Node.
        const module = await import("file://" + fullPath);
        // Expect default export to be SkillDescriptor or a function returning it
        const skill = module.default;
        if (skill && typeof skill.id === "string" && typeof skill.run === "function") {
          externals.push(skill);
        }
      } catch (e) {
        console.error(`[PhaseZero] Failed to load skill ${file}:`, e);
      }
    }
    return externals;
  } catch (e) {
    // If directory doesn't exist, just return empty
    return [];
  }
}

// Helper for ESM dirname
function getDirname() {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return __dirname;
  }
}

/** Load declarative skills from a root directory following the scheme: category/skill/{manifest.json, skill.md, handler.js} */
async function loadDeclarativeSkills(rootDir: string): Promise<SkillDescriptor[]> {
  const list: SkillDescriptor[] = [];
  try {
    // Check if root exists first
    try { await fs.promises.access(rootDir); } catch { return []; }

    const categories = await fs.promises.readdir(rootDir, { withFileTypes: true });
    for (const cat of categories) {
      if (!cat.isDirectory()) continue;

      const catPath = path.join(rootDir, cat.name);
      const skills = await fs.promises.readdir(catPath, { withFileTypes: true });

      for (const skillDir of skills) {
        if (!skillDir.isDirectory()) continue;

        const skillPath = path.join(catPath, skillDir.name);
        const manifestPath = path.join(skillPath, "manifest.json");

        try {
          // 1. Valid Manifest?
          await fs.promises.access(manifestPath);
          const manifestContent = await fs.promises.readFile(manifestPath, "utf-8");
          const manifest = JSON.parse(manifestContent);

          // 2. Documentation Override (skill.md)
          const mdPath = path.join(skillPath, "skill.md");
          let description = manifest.description;
          try {
            const mdContent = await fs.promises.readFile(mdPath, "utf-8");
            if (mdContent.trim()) {
              description = mdContent;
            }
          } catch { }

          // 3. Handler Binding
          const handlerRelPath = manifest.handler || "./handler.js";
          const handlerAbsPath = path.resolve(skillPath, handlerRelPath);

          // Dynamic import (supports file:// for absolute paths in ESM)
          const handlerModule = await import("file://" + handlerAbsPath);
          const runFn = handlerModule.default;

          if (typeof runFn !== "function") {
            console.warn(`[PhaseZero] Skill ${manifest.id} handler is not a default export function.`);
            continue;
          }

          list.push({
            id: manifest.id,
            name: manifest.name,
            description: description,
            group: manifest.group || cat.name,
            riskLevel: manifest.riskLevel,
            tokenEstimate: manifest.tokenEstimate,
            schema: manifest.schema,
            run: runFn
          });

        } catch (e: any) {
          // Silent skip for non-skill dirs, explicit error for broken skills
          if (e.code !== 'ENOENT') {
            console.warn(`[PhaseZero] Failed to load skill at ${skillPath}: ${e.message}`);
          }
        }
      }
    }
  } catch (e) {
    console.warn(`[PhaseZero] Error scanning skills dir ${rootDir}:`, e);
  }
  return list;
}

/** Get all known skills. Merges: Legacy Builtins -> External (Global) -> Builtin Declarative -> Project Workspace */
export async function loadSkillDescriptors(forceReload = false, projectRoot?: string): Promise<SkillDescriptor[]> {
  if (loadedSkills.length > 0 && !forceReload) {
    return loadedSkills;
  }

  // 1. Legacy
  const legacy = BUILTIN_SKILLS;

  // 2. Global External (~/.phasezero/skills)
  const legacyExternal = await loadExternalSkills();

  // 3. Project Workspace Skills (projectRoot/.phasezero/skills)
  let workspaceSkills: SkillDescriptor[] = [];
  if (projectRoot) {
    workspaceSkills = await loadDeclarativeSkills(path.join(projectRoot, ".phasezero/skills"));
  }

  // Merge (Last write wins / overrides by ID)
  const map = new Map<string, SkillDescriptor>();

  [...legacy, ...legacyExternal, ...workspaceSkills].forEach(s => {
    map.set(s.id, s);
  });

  loadedSkills = Array.from(map.values());
  return loadedSkills;
}

/** Get only skills that are enabled in config. Omitted or true = enabled. */
export async function loadEnabledSkills(config: PhaseZeroConfig): Promise<SkillDescriptor[]> {
  const descriptors = await loadSkillDescriptors();
  return descriptors.filter((s) => config.skillsEnabled[s.id] !== false);
}

/** Get skill by id. */
export function getSkillById(id: string): SkillDescriptor | undefined {
  return BUILTIN_SKILLS.find((s) => s.id === id);
}
