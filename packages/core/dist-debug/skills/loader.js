import { codeGenerationSkill } from "./code-generation.js";
import { documentationSkill } from "./documentation.js";
import { githubWorkflowSkill } from "./github-workflow.js";
import { subagentSkill } from "./subagent.js";
import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "../config/paths.js";
const BUILTIN_SKILLS = [
    codeGenerationSkill,
    documentationSkill,
    githubWorkflowSkill,
    subagentSkill,
];
// Simple in-memory cache to avoid re-scanning every request
let loadedSkills = [];
/** Load external skills from ~/.phasezero/skills/*.js */
async function loadExternalSkills() {
    const skillsDir = path.join(resolveStateDir(), "skills");
    try {
        const entries = await fs.promises.readdir(skillsDir);
        const jsFiles = entries.filter((f) => f.endsWith(".js"));
        const externals = [];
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
            }
            catch (e) {
                console.error(`[PhaseZero] Failed to load skill ${file}:`, e);
            }
        }
        return externals;
    }
    catch (e) {
        // If directory doesn't exist, just return empty
        return [];
    }
}
/** Get all known skill descriptors (for UI and agent). Merges builtins + external. */
export async function loadSkillDescriptors(forceReload = false) {
    if (loadedSkills.length > 0 && !forceReload) {
        return loadedSkills;
    }
    const externals = await loadExternalSkills();
    loadedSkills = [...BUILTIN_SKILLS, ...externals];
    return loadedSkills;
}
/** Get only skills that are enabled in config. Omitted or true = enabled. */
export async function loadEnabledSkills(config) {
    const descriptors = await loadSkillDescriptors();
    return descriptors.filter((s) => config.skillsEnabled[s.id] !== false);
}
/** Get skill by id. */
export function getSkillById(id) {
    return BUILTIN_SKILLS.find((s) => s.id === id);
}
//# sourceMappingURL=loader.js.map