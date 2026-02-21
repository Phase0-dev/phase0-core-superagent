/**
 * Subagent skill: spawns an isolated child agent with bounded memory and context.
 *
 * This is the Skill definition that exposes the sub-agent capability to the LLM.
 * It delegates the actual execution to the runtime's `spawnSubAgent` function,
 * which handles isolation, context scoping, and budget management.
 */

import type { SkillDescriptor, SkillRunArgs, SkillResult } from "../registry/types.js";

import { loadConfig } from "../../config/io.js";
import { resolveConfigPath } from "../../config/paths.js";

export const subagentSkill: SkillDescriptor = {
    id: "subagent",
    name: "spawn_subagent",
    description:
        "Spawn a child agent to perform a specific task in isolation. Input: { prompt: <task_description>, options: { role, context, constraints, tool_allowlist } }. Returns structured JSON.",
    schema: {
        type: "object",
        properties: {
            prompt: { type: "string", description: "The specific task for the sub-agent" },
            options: {
                type: "object",
                properties: {
                    role: { type: "string", description: "The role/persona for the sub-agent" },
                    context: { type: "string", description: "Additional context or constraints" },
                    constraints: {
                        type: "string",
                        description: "Comma-separated list of explicit constraints (e.g. 'no external tools', 'max 3 steps')"
                    },
                    tool_allowlist: {
                        type: "string",
                        description: "Comma-separated list of allowed tool IDs (e.g. 'read_file, memory_search'). If omitted, defaults to safe tools."
                    }
                },
            },
        },
        required: ["prompt"],
    },

    run: async (args: SkillRunArgs): Promise<SkillResult> => {
        const { projectRoot, prompt, options, llmProvider, executionDepth = 0 } = args;
        const role = (options?.role as string) || "general helper";
        const scopedContext = (options?.context as string) || "";
        const constraintsRaw = (options?.constraints as string) || "";
        const toolsRaw = (options?.tool_allowlist as string) || "";

        const constraints = constraintsRaw.split(",").map(s => s.trim()).filter(Boolean);
        const toolAllowlist = toolsRaw.split(",").map(s => s.trim()).filter(Boolean);

        try {
            // Load config to pass to sub-agent
            const configPath = resolveConfigPath({ projectRoot });
            const config = await loadConfig(configPath);

            // Dynamic import to break circular dependency (loop <-> loader <-> subagent)
            const { spawnSubAgent } = await import("../../agent/execution/sub-agent.js");

            // Execute via runtime
            const result = await spawnSubAgent({
                projectRoot,
                config,
                llmProvider,
                parentDepth: executionDepth,
                role,
                task: prompt,
                scopedContext,
                constraints,
                toolAllowlist: toolAllowlist.length > 0 ? toolAllowlist : undefined,
            });

            return {
                ok: result.ok,
                output: formatSubAgentOutput(result),
                error: result.error,
            };
        } catch (err) {
            return {
                ok: false,
                error: `Failed to spawn sub-agent: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};

/**
 * Format the structured sub-agent result into a readable string for the parent agent.
 */
function formatSubAgentOutput(result: import("../../agent/types.js").SubAgentResult): string {
    if (!result.ok) {
        return `[Sub-Agent Failed]\nError: ${result.error || "Unknown error"}`;
    }

    const sections = [
        `# Sub-Agent Report (ID: ${result.agentId})`,
        `**Status**: ${result.ok ? "Success" : "Failed"}`,
        "",
    ];

    if (result.findings?.length) {
        sections.push("## Findings");
        result.findings.forEach((f) => sections.push(`- ${f}`));
        sections.push("");
    }

    if (result.output) {
        sections.push("## Detailed Output");
        // Truncate if too long (parent context budget is precious)
        const maxOutput = 2000;
        const trimmed = result.output.length > maxOutput
            ? result.output.slice(0, maxOutput) + "\n[... output truncated ...]"
            : result.output;
        sections.push(trimmed);
    }

    if (result.modifiedFiles?.length) {
        sections.push("", "## Modified Files");
        result.modifiedFiles.forEach((f) => sections.push(`- ${f}`));
    }

    sections.push("", `*Metadata: ${result.tokensUsed} tokens used, ${result.stepsTaken} steps taken.*`);

    return sections.join("\n");
}
