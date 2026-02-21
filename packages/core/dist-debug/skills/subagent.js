/**
 * Subagent skill: spawns an isolated child agent with bounded memory and context.
 * OpenClaw-level features:
 *   - Memory isolation: child uses a temp directory for short-term memory
 *   - Bounded context: child maxLoopSteps capped, context limited
 *   - Structured output: returns JSON with sections (findings, recommendations, confidence)
 *   - Error reporting: parent gets actionable info even on failure
 */
export const subagentSkill = {
    id: "subagent",
    name: "run_subagent",
    description: "Spawn a child agent to perform a specific task in isolation. Input: { prompt: <task_description>, options: { role?: string, context?: string } }. Returns structured JSON with findings, recommendations, and confidence.",
    run: async (args) => {
        const { projectRoot, prompt, options } = args;
        const role = options?.role || "general";
        const context = options?.context || "";
        const fullPrompt = buildSubagentPrompt(role, context, prompt);
        try {
            const { runLoop } = await import("../agent/runtime/loop.js");
            const { loadConfig } = await import("../config/io.js");
            const { resolveConfigPath } = await import("../config/paths.js");
            const fs = await import("node:fs/promises");
            const path = await import("node:path");
            const os = await import("node:os");
            const configPath = resolveConfigPath({ projectRoot });
            const parentConfig = await loadConfig(configPath);
            // Create isolated temp directory for child memory
            const isolatedDir = await fs.mkdtemp(path.join(os.tmpdir(), "phasezero-subagent-"));
            // Create minimal required files in isolated dir
            const phasezeroDir = path.join(isolatedDir, ".phasezero");
            const memoryDir = path.join(phasezeroDir, "memory");
            await fs.mkdir(memoryDir, { recursive: true });
            // Initialize empty memory files in isolated dir
            const emptyMemory = JSON.stringify({
                version: 1,
                entries: [],
                updatedAt: new Date().toISOString(),
            });
            await fs.writeFile(path.join(memoryDir, "short-term.json"), emptyMemory, "utf-8");
            await fs.writeFile(path.join(memoryDir, "long-term.json"), emptyMemory, "utf-8");
            // Copy bootstrap files from parent for context, but use isolated memory
            const bootstrapFiles = [
                "SOUL.md",
                "IDENTITY.md",
                "USER.md",
                "AGENTS.md",
            ];
            for (const f of bootstrapFiles) {
                try {
                    const content = await fs.readFile(path.join(projectRoot, f), "utf-8");
                    await fs.writeFile(path.join(isolatedDir, f), content, "utf-8");
                }
                catch {
                    // Parent may not have all files
                }
            }
            // Run child loop with bounded config
            const childConfig = {
                ...parentConfig,
                maxLoopSteps: Math.min(parentConfig.maxLoopSteps ?? 10, 8),
                contextSize: Math.min(parentConfig.contextSize ?? 8192, 4096),
                maxTokenBudget: Math.min((parentConfig.maxTokenBudget ?? 0) || 50000, 50000),
                compressMemoryEveryRuns: 0, // No memory compression for child
                sessionHistoryTurns: 5, // Limited history
            };
            const result = await runLoop({
                projectRoot: isolatedDir,
                config: childConfig,
                prompt: fullPrompt,
                sessionId: `subagent-${Date.now()}`,
                llmProvider: args.llmProvider,
            });
            // Clean up isolated directory
            await fs
                .rm(isolatedDir, { recursive: true, force: true })
                .catch(() => { });
            if (!result.ok) {
                return {
                    ok: false,
                    error: `Sub-agent failed: ${result.error || "Unknown error"}`,
                    output: formatSubagentOutput({
                        role,
                        task: prompt,
                        status: "failure",
                        findings: [],
                        recommendations: [],
                        confidence: 0,
                        rawOutput: result.error || result.output || "",
                        reflection: result.reflection,
                    }),
                };
            }
            // Try to parse structured output from the child
            const structured = parseSubagentOutput(result.output, role, prompt);
            structured.reflection = result.reflection;
            structured.tokensUsed = result.tokensUsed;
            return {
                ok: true,
                output: formatSubagentOutput(structured),
            };
        }
        catch (err) {
            return {
                ok: false,
                error: `Failed to spawn sub-agent: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    },
};
function buildSubagentPrompt(role, context, task) {
    return `You are a specialized sub-agent with role: ${role}.

${context ? `Additional context:\n${context}\n` : ""}

Your task:
${task}

IMPORTANT: Structure your response with clear sections:
1. **Findings**: Key observations and discoveries (bullet points)
2. **Recommendations**: Actionable suggestions (bullet points)  
3. **Summary**: Brief overall conclusion (1-2 paragraphs)

Be thorough but concise. Focus on delivering actionable, well-structured output.`;
}
function parseSubagentOutput(rawOutput, role, task) {
    const findings = [];
    const recommendations = [];
    // Try to extract structured sections
    const findingsMatch = rawOutput.match(/(?:findings|observations|discoveries)[:\s]*\n((?:[-*•]\s*.+\n?)+)/i);
    if (findingsMatch) {
        findings.push(...findingsMatch[1]
            .split("\n")
            .map((l) => l.replace(/^[-*•]\s*/, "").trim())
            .filter(Boolean));
    }
    const recsMatch = rawOutput.match(/(?:recommendations|suggestions|actions)[:\s]*\n((?:[-*•]\s*.+\n?)+)/i);
    if (recsMatch) {
        recommendations.push(...recsMatch[1]
            .split("\n")
            .map((l) => l.replace(/^[-*•]\s*/, "").trim())
            .filter(Boolean));
    }
    // Determine status from content
    const hasSubstance = rawOutput.length > 50 && (findings.length > 0 || recommendations.length > 0);
    const hasError = rawOutput.toLowerCase().includes("error") || rawOutput.toLowerCase().includes("failed");
    return {
        role,
        task,
        status: hasSubstance ? "success" : hasError ? "failure" : "partial",
        findings: findings.length > 0
            ? findings
            : rawOutput.length > 50
                ? [`Raw output: ${rawOutput.slice(0, 200)}`]
                : ["No structured findings extracted."],
        recommendations: recommendations.length > 0
            ? recommendations
            : ["Review the raw output for actionable items."],
        confidence: hasSubstance ? 0.7 : 0.3,
        rawOutput,
    };
}
function formatSubagentOutput(data) {
    const sections = [
        `## Sub-Agent Report (${data.role})`,
        `**Task**: ${data.task}`,
        `**Status**: ${data.status}`,
        `**Confidence**: ${Math.round(data.confidence * 100)}%`,
        "",
        "### Findings",
        ...data.findings.map((f) => `- ${f}`),
        "",
        "### Recommendations",
        ...data.recommendations.map((r) => `- ${r}`),
    ];
    if (data.reflection) {
        sections.push("", "### Reflection", `- Goal completed: ${data.reflection.goalCompleted}`, `- Accomplishments: ${data.reflection.accomplishments}`, `- Gaps: ${data.reflection.gaps || "None identified"}`);
    }
    if (data.tokensUsed) {
        sections.push("", `*Tokens used: ${data.tokensUsed}*`);
    }
    return sections.join("\n");
}
//# sourceMappingURL=subagent.js.map