import type { SkillDescriptor } from "./types.js";
/**
 * Subagent skill: spawns an isolated child agent with bounded memory and context.
 * OpenClaw-level features:
 *   - Memory isolation: child uses a temp directory for short-term memory
 *   - Bounded context: child maxLoopSteps capped, context limited
 *   - Structured output: returns JSON with sections (findings, recommendations, confidence)
 *   - Error reporting: parent gets actionable info even on failure
 */
export declare const subagentSkill: SkillDescriptor;
