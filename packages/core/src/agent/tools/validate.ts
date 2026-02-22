/**
 * Tool Input Validation — Extracted from executor.ts
 *
 * Validates normalized tool input against the skill's JSON schema
 * definition. Checks required fields and type constraints.
 *
 * Separation rationale: Validation is a distinct concern from execution.
 * Extracting it allows independent testing and reuse in tool preview,
 * dry-run, and schema documentation generation.
 */

import type { SkillInputSchema } from "../../skills/registry/types.js";

/**
 * Validate normalized input against skill schema.
 * Returns error message if validation fails, null if valid.
 */
export function validateToolInput(
    normalized: { prompt: string; options?: Record<string, unknown> },
    schema?: SkillInputSchema,
): string | null {
    if (!schema?.required?.length) return null;

    for (const key of schema.required) {
        const val =
            key === "prompt" ? normalized.prompt : normalized.options?.[key];
        if (val === undefined || val === null)
            return `Missing required argument: ${key}`;
        if (schema.properties?.[key]?.type === "string" && typeof val !== "string") {
            return `Argument '${key}' must be a string`;
        }
    }
    return null;
}
