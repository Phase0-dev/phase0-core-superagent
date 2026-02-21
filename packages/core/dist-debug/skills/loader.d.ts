/**
 * Skill loader: discover skills from core/skills (and optionally extra dirs from config).
 * Returns list of skill ids/names for UI and enabled set from config.
 * External skill dirs can be added via config later (documented in comments).
 */
import type { PhaseZeroConfig } from "../config/schema.js";
import type { SkillDescriptor } from "./types.js";
/** Get all known skill descriptors (for UI and agent). Merges builtins + external. */
export declare function loadSkillDescriptors(forceReload?: boolean): Promise<SkillDescriptor[]>;
/** Get only skills that are enabled in config. Omitted or true = enabled. */
export declare function loadEnabledSkills(config: PhaseZeroConfig): Promise<SkillDescriptor[]>;
/** Get skill by id. */
export declare function getSkillById(id: string): SkillDescriptor | undefined;
