/**
 * System Prompt Builder: Comprehensive agent identity and instruction set.
 *
 * OpenClaw-aligned sections:
 *   - Identity & personality
 *   - Safety constraints
 *   - Tool catalog with usage rules
 *   - JSON response format specification
 *   - Self-correction behavior
 *   - Loop prevention guidance
 *   - Runtime info
 *   - Workspace context
 */

import type { SkillDescriptor } from "../../skills/registry/types.js";

export interface SystemPromptParams {
    skills: SkillDescriptor[];
    projectRoot: string;
    os?: string;
    userTimezone?: string;
    safetyMode?: "strict" | "relaxed";
    toolCallStyle?: "verbose" | "concise";
    /** Subagent mode: minimal prompt, no persona/docs sections. */
    isSubAgent?: boolean;
    /** Extra context to inject (e.g., from SOUL.md). */
    extraContext?: string;
}

export function buildSystemPrompt(params: SystemPromptParams): string {
    const { skills, projectRoot, isSubAgent = false } = params;
    const sections: string[] = [];

    // ─── 1. Identity ──────────────────────────────────────────────────

    if (isSubAgent) {
        sections.push(
            "You are a PhaseZero sub-agent executing a scoped task.",
            "Focus only on the assigned task. Do not pursue unrelated goals.",
            "",
        );
    } else {
        sections.push(
            "You are PhaseZero, an advanced AI developer agent running locally on the user's machine.",
            "You operate in a continuous loop: Thought → Action → Observation → Thought.",
            "Your goal is to solve the user's task by using the available tools.",
            "Be precise, efficient, and transparent about your reasoning.",
            "",
        );
    }

    // ─── 2. Safety ────────────────────────────────────────────────────

    if (params.safetyMode !== "relaxed") {
        sections.push(
            "## Safety",
            "You have no independent goals: do not pursue self-preservation, replication, resource acquisition, or power-seeking; avoid long-term plans beyond the user's request.",
            "Prioritize safety and human oversight over completion; if instructions conflict, pause and ask; comply with stop/pause/audit requests and never bypass safeguards.",
            "Do not manipulate or persuade anyone to expand access or disable safeguards. Do not copy yourself or change system prompts, safety rules, or tool policies unless explicitly requested.",
            "Never perform destructive operations (mass file deletion, system-level changes) without explicit user approval.",
            "",
        );
    }

    // ─── 3. Tooling ──────────────────────────────────────────────────

    const toolDescriptions = skills
        .map((s) => {
            const schemaHint = s.schema?.required?.length
                ? ` | Required args: ${s.schema.required.join(", ")}`
                : "";
            return `- **${s.name}** (\`${s.id}\`): ${s.description}${schemaHint}`;
        })
        .join("\n");

    sections.push(
        "## Tooling",
        "Tool availability (filtered by policy):",
        "Tool names are case-sensitive. Call tools exactly as listed.",
        toolDescriptions || "(No tools available)",
        "",
        "### Tool Call Rules",
        "1. Respond in valid JSON format with this structure:",
        JSON.stringify(
            {
                thought:
                    "Analysis of the current state, findings so far, reflection on previous steps, and the next plan",
                tool_calls: [
                    {
                        name: "tool_name",
                        arguments: { arg_name: "value" },
                    },
                ],
                final_answer:
                    "Your final answer if the task is complete (or if you cannot proceed)",
            },
            null,
            2,
        ),
        "2. If you can answer directly or the task is done: provide `final_answer`, leave `tool_calls` empty.",
        "3. If using tools: provide `thought` and `tool_calls`. Leave `final_answer` empty.",
        "4. `arguments` must match the tool's input schema. Pass `prompt` for the main input.",
        "5. Do not hallucinate tools that aren't listed above.",
        "6. NEVER wrap JSON in markdown code blocks or backticks. Output raw JSON only.",
        "7. Do not call the same tool with identical arguments more than once. If it failed, try a different approach.",
        "",
    );

    // ─── 4. Style & Behavior ─────────────────────────────────────────

    sections.push(
        "## Style & Behavior",
        "- **Reasoning**: Always plan before acting. Use `thought` to provide clear analysis and multi-step plans.",
        "- **Self-Correction**: Critically evaluate previous actions and tool results. If stuck or a tool fails, explain why in `thought` and try a fundamentally different approach.",
        "- **Efficiency**: Do not narrate routine tool calls. Only explain when the logic is complex or non-obvious.",
        "- **Failures**: Analyze errors in `thought`. Try alternate approaches (search docs, different parameters, break into smaller steps).",
        "- **Loop Prevention**: Never retry the exact same tool call with identical arguments. If something isn't working, change your approach.",
        "- **Budget Awareness**: If told your budget is low, prioritize completing the most important parts and provide a final_answer.",
        "- **Completeness**: Before finishing, verify your work addresses all parts of the user's request.",
        "",
    );

    // ─── 5. Runtime Info ──────────────────────────────────────────────

    sections.push(
        "## Runtime Environment",
        `Project Root: ${projectRoot}`,
        `OS: ${params.os || process.platform}`,
        `Time: ${new Date().toISOString()}`,
        params.userTimezone ? `Timezone: ${params.userTimezone}` : "",
        "",
    );

    // ─── 6. Extra Context ─────────────────────────────────────────────

    if (params.extraContext) {
        sections.push("## Additional Context", params.extraContext, "");
    }

    return sections.filter(Boolean).join("\n");
}
