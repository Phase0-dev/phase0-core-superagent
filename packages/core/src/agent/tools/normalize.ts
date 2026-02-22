/**
 * Tool Input Normalization — Extracted from executor.ts
 *
 * Handles LLM argument variations. The LLM may pass the primary argument
 * under different names (prompt, input, query, task, etc.). This module
 * normalizes all variations to { prompt, options }.
 *
 * Separation rationale: This is a pure transform function with no
 * side effects. Extracting it makes it independently testable and
 * reusable by other tool-related modules (e.g., batch executor,
 * tool preview, tool documentation generator).
 */

import type { SkillInputSchema } from "../../skills/registry/types.js";

/** Common LLM alternates for the primary "prompt" argument. */
const PROMPT_ALIASES = [
    "prompt", "input", "topic", "what", "query", "task",
    "description", "message", "content", "text",
] as const;

/**
 * Normalize raw tool arguments to { prompt, options } for skill.run.
 * Schema-aware: if schema declares required keys beyond 'prompt',
 * all raw input goes to options to preserve them.
 */
export function normalizeInput(
    input: Record<string, unknown>,
    schema?: SkillInputSchema,
): { prompt: string; options?: Record<string, unknown> } {
    const requiredKeys = schema?.required ?? [];
    const hasSchemaSpecificKeys = requiredKeys.some(k => k !== "prompt");

    // If the schema declares specific required keys (path, content, target, etc.),
    // pass everything as options to avoid stripping required args.
    if (hasSchemaSpecificKeys) {
        const prompt = typeof input.prompt === "string" ? input.prompt : "";
        const options: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(input)) {
            if (k !== "prompt") options[k] = v;
        }
        return { prompt, options: Object.keys(options).length ? options : undefined };
    }

    // Generic skills: search for prompt by alias
    let promptVal: unknown = "";
    for (const key of PROMPT_ALIASES) {
        const v = input[key];
        if (v != null && (typeof v === "string" ? v.trim() : String(v).trim())) {
            promptVal = v;
            break;
        }
    }
    const prompt =
        typeof promptVal === "string" ? promptVal : String(promptVal ?? "");
    const options = input.options as Record<string, unknown> | undefined;
    const rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
        if (
            k !== "prompt" &&
            !PROMPT_ALIASES.includes(k as any) &&
            k !== "options"
        )
            rest[k] = v;
    }
    return {
        prompt: prompt.trim() || "",
        options:
            options && typeof options === "object"
                ? { ...options, ...rest }
                : Object.keys(rest).length
                    ? rest
                    : undefined,
    };
}
