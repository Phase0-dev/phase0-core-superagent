import fs from "node:fs/promises";
import path from "node:path";
import type { LLMProvider } from "../../llm/provider.js";
import type { StepLogEntry } from "../types.js";

/**
 * Auto-Memory Extraction
 * 
 * Analyzes the completed session to extract durable patterns, conventions,
 * and user preferences, appending them to a human-readable MEMORY.md file.
 */
export async function writeAutoMemory(
    projectRoot: string,
    prompt: string,
    output: string | undefined,
    steps: StepLogEntry[],
    llmProvider?: LLMProvider,
): Promise<void> {
    if (!llmProvider) return; // Require LLM for high-quality extraction

    const systemPrompt = `You are a memory extraction sub-system.
Your job is to identify durable project conventions, technical gotchas, and user preferences from the provided interaction.
ONLY extract information that will be useful for FUTURE, UNRELATED tasks.
Do NOT extract transient details like "we fixed a bug in file X" or "we created feature Y".
Do extract things like "uses Vitest for testing", "prefers early returns", "always requires a specific header".

Format your output as a concise bulleted list.
If NO durable patterns exist, respond with EXACTLY the word: NONE`;

    const userPrompt = `User Request:
${prompt.slice(0, 2000)}

Agent Output:
${(output || "").slice(0, 3000)}`;

    try {
        const response = await llmProvider.chat(
            [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }] as import("../../llm/provider.js").ChatMessage[]
        );

        const text = response.choices[0]?.message.content.trim() || "";
        if (!text || text === "NONE" || text.includes("NONE")) {
            return;
        }

        // Write to MEMORY.md
        const memoryPath = path.join(projectRoot, ".phasezero", "MEMORY.md");

        let existing = "";
        try {
            existing = await fs.readFile(memoryPath, "utf-8");
        } catch {
            // File doesn't exist yet
            existing = "# Auto-Learned Project Memory\n\nThis file contains learned preferences and conventions. Feel free to edit it.\n\n";
        }

        // Very basic deduplication check to prevent repeating the same exact line
        const existingLines = new Set(existing.split("\n").map((l: string) => l.trim()));
        const newLines = text.split("\n")
            .filter((l: string) => l.trim().startsWith("-") || l.trim().startsWith("*"))
            .filter((l: string) => !existingLines.has(l.trim()));

        if (newLines.length > 0) {
            const timestamp = new Date().toISOString().slice(0, 10);
            const toAppend = `\n### Added ${timestamp}\n${newLines.join("\n")}\n`;
            await fs.writeFile(memoryPath, existing + toAppend, "utf-8");
        }

    } catch (err) {
        // Silently fail on extraction errors to not break the main loop
        console.warn("[Auto-Memory] Extraction failed:", err instanceof Error ? err.message : String(err));
    }
}
