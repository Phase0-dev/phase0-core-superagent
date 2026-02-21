import { Skill } from "./skill.js";
/**
 * Code generation skill with real LLM reasoning.
 * When an LLM provider is available, the skill:
 *   1. Builds a code-generation-specific prompt
 *   2. Calls the LLM to generate actual code
 *   3. Returns the generated code with metadata
 *
 * Falls back to a structured placeholder if no LLM is available.
 */
export class CodeGenerationSkill extends Skill {
    get id() {
        return "code-generation";
    }
    get name() {
        return "Code Generation";
    }
    get description() {
        return "Generate or modify code files on the local filesystem based on user instructions. Uses LLM reasoning internally to produce high-quality code.";
    }
    get schema() {
        return {
            type: "object",
            properties: {
                prompt: { type: "string", description: "What code to write or modify" },
                options: {
                    type: "object",
                    properties: {
                        language: { type: "string", description: "Programming language" },
                        path: { type: "string", description: "File path to write to" },
                    },
                },
            },
            required: ["prompt"],
        };
    }
    async run(args) {
        const opts = (args.options || {});
        const language = opts.language || "typescript";
        const targetPath = opts.path || "generated-code";
        // If LLM provider is available, use real code generation
        if (args.llmProvider?.isReady()) {
            return this.generateWithLLM(args.llmProvider, args.prompt, language, targetPath, args.projectRoot);
        }
        // Fallback: structured placeholder
        return {
            ok: true,
            output: [
                `## Code Generation Request`,
                `**Task**: ${args.prompt}`,
                `**Language**: ${language}`,
                `**Target**: ${targetPath}`,
                ``,
                `> No LLM provider available. To enable real code generation, configure an LLM provider in phasezero.json.`,
                ``,
                `### Planned Structure`,
                `- Parse the task requirements`,
                `- Generate ${language} code following best practices`,
                `- Write to ${targetPath}`,
            ].join("\n"),
        };
    }
    async generateWithLLM(llm, prompt, language, targetPath, projectRoot) {
        const systemPrompt = `You are a senior software engineer. Generate high-quality ${language} code based on the user's request.

Rules:
1. Write clean, well-documented code following ${language} best practices.
2. Include type annotations where applicable.
3. Add JSDoc/docstring comments for public APIs.
4. Handle edge cases and errors properly.
5. Output ONLY the code, wrapped in a markdown code block with the language tag.
6. If the task involves modifying existing code, show the complete modified file.
7. After the code block, briefly explain key design decisions (2-3 sentences max).`;
        try {
            const completion = await llm.chat([
                { role: "system", content: systemPrompt },
                { role: "user", content: `Task: ${prompt}\nLanguage: ${language}\nTarget path: ${targetPath}\nProject root: ${projectRoot}` },
            ]);
            const content = completion.choices[0]?.message?.content;
            if (!content) {
                return {
                    ok: false,
                    error: "LLM returned empty response for code generation.",
                };
            }
            // Extract code block if present
            const codeBlockMatch = content.match(/```(?:\w+)?\s*\n([\s\S]*?)```/);
            const code = codeBlockMatch ? codeBlockMatch[1].trim() : content;
            const explanation = codeBlockMatch
                ? content.slice(content.lastIndexOf("```") + 3).trim()
                : "";
            // Optionally write the file
            if (targetPath && targetPath !== "generated-code") {
                try {
                    const fs = await import("node:fs/promises");
                    const path = await import("node:path");
                    const fullPath = path.resolve(projectRoot, targetPath);
                    await fs.mkdir(path.dirname(fullPath), { recursive: true });
                    await fs.writeFile(fullPath, code, "utf-8");
                }
                catch (writeErr) {
                    // Non-fatal: still return the generated code
                }
            }
            return {
                ok: true,
                output: [
                    `## Generated Code (${language})`,
                    `**File**: ${targetPath}`,
                    "",
                    "```" + language,
                    code,
                    "```",
                    "",
                    explanation ? `### Design Notes\n${explanation}` : "",
                ]
                    .filter(Boolean)
                    .join("\n"),
            };
        }
        catch (err) {
            return {
                ok: false,
                error: `Code generation LLM call failed: ${err instanceof Error ? err.message : String(err)}`,
            };
        }
    }
}
// Export a robust descriptor for backward compat or easy loading
export const codeGenerationSkill = new CodeGenerationSkill().toDescriptor();
//# sourceMappingURL=code-generation.js.map