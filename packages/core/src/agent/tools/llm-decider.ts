/**
 * LLM Tool Decider: Model-driven tool selection and reasoning.
 *
 * OpenClaw-aligned features:
 *   - Budget-aware: injects remaining budget into decision context
 *   - Tool gating: respects allowed/blocked tool lists
 *   - Justification: can request per-tool-call justifications
 *   - Token tracking: captures usage from completions
 *   - Robust JSON parsing: handles code blocks, partial JSON
 *   - Step history: sends previous step outcomes for self-correction
 */

import type {
    ToolDecider,
    ToolDeciderResult,
    StepLogEntry,
    ToolGatingPolicy,
} from "../types.js";
import type { LLMProvider, ChatMessage } from "../../llm/provider.js";
import type { SkillDescriptor } from "../../skills/registry/types.js";
import { buildSystemPrompt } from "../context/system.js";
import type { TranscriptMessage } from "../types.js";

export class LLMToolDecider implements ToolDecider {
    constructor(private llm: LLMProvider) { }

    async decide(params: {
        projectRoot: string;
        prompt: string;
        context: string;
        sessionHistory: TranscriptMessage[];
        enabledSkillIds: string[];
        previousSteps: StepLogEntry[];
        skills: SkillDescriptor[];
        toolGating?: ToolGatingPolicy;
        remainingBudget?: number;
    }): Promise<ToolDeciderResult> {
        const {
            projectRoot,
            prompt,
            context,
            sessionHistory,
            skills,
            previousSteps,
            toolGating,
            remainingBudget,
        } = params;

        // 1. Build System Prompt
        const systemPrompt = buildSystemPrompt({
            skills,
            projectRoot,
            toolCallStyle: "verbose",
        });

        // 2. Format recent session history (capped at 10 messages)
        const historyText = sessionHistory
            .slice(-10)
            .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 500)}`)
            .join("\n");

        // 3. Previous steps summary (for self-correction)
        let stepsText = "";
        if (previousSteps.length > 0) {
            stepsText = "\nPrevious Steps:\n" + previousSteps
                .slice(-5)
                .map((s) => {
                    const tools = s.toolCalls
                        .map((t) => `${t.toolId}${t.error ? ` (ERROR: ${t.error.slice(0, 100)})` : " (ok)"}`)
                        .join(", ");
                    const results = s.toolResults
                        .map((r) => {
                            if (r.error) return `Error: ${r.error.slice(0, 150)}`;
                            const out = typeof r.output === "string" ? r.output : JSON.stringify(r.output);
                            return out?.slice(0, 200) || "(no output)";
                        })
                        .join("; ");
                    return `Step ${s.stepIndex}: [${tools}] → ${results}${s.reflection ? ` | Reflection: ${s.reflection.slice(0, 100)}` : ""}`;
                })
                .join("\n");
        }

        // 4. Budget awareness
        let budgetHint = "";
        if (remainingBudget !== undefined && remainingBudget > 0) {
            if (remainingBudget < 5000) {
                budgetHint = "\n⚠️ LOW BUDGET: Only ~" + remainingBudget + " tokens remaining. Wrap up quickly and provide a final_answer.";
            } else if (remainingBudget < 20000) {
                budgetHint = "\nBudget note: ~" + remainingBudget + " tokens remaining. Be efficient.";
            }
        }

        // 5. Tool gating hint
        let gatingHint = "";
        if (toolGating?.requireJustification) {
            gatingHint = "\nIMPORTANT: Provide a 'justification' field for each tool call explaining why it's needed.";
        }

        // 6. Construct user message
        const userContent = [
            `Context:\n${context.slice(0, 8000)}`, // Cap context in prompt
            historyText ? `\nSession History:\n${historyText}` : "",
            stepsText,
            budgetHint,
            gatingHint,
            `\nTask: ${prompt}`,
        ]
            .filter(Boolean)
            .join("\n");

        const messages: ChatMessage[] = [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent },
        ];

        // 7. Call LLM
        try {
            const completion = await this.llm.chat(messages, { jsonMode: true });
            const content = completion.choices?.[0]?.message?.content;

            // Extract token usage
            const tokenUsage = completion.usage
                ? {
                    prompt_tokens: completion.usage.prompt_tokens ?? 0,
                    completion_tokens: completion.usage.completion_tokens ?? 0,
                    total_tokens: completion.usage.total_tokens ?? 0,
                }
                : undefined;

            if (!content) {
                throw new Error("Empty response from LLM");
            }

            // 8. Parse JSON (robust: handles code blocks, markdown)
            const parsed = parseToolDecision(content);

            // 9. Map to ToolDeciderResult
            const toolCalls = Array.isArray(parsed.tool_calls)
                ? parsed.tool_calls
                    .map((c: any) => ({
                        toolId: String(c.name || c.tool_id || c.toolId || ""),
                        input: c.arguments || c.input || {},
                        justification: c.justification,
                    }))
                    .filter((c: any) => c.toolId) // Filter empty tool IDs
                : [];

            const done = !!parsed.final_answer || toolCalls.length === 0;

            return {
                toolCalls,
                continueReasoning: parsed.thought || parsed.reasoning || "",
                done,
                finalText: parsed.final_answer || parsed.finalAnswer || undefined,
                tokenUsage,
            };
        } catch (err) {
            console.error("LLM Tool Decider Error:", err);
            return {
                toolCalls: [],
                continueReasoning:
                    "Error in tool decider: " +
                    (err instanceof Error ? err.message : String(err)),
                done: true,
                finalText:
                    "I encountered an error while thinking. Please check the logs.",
            };
        }
    }
}

/**
 * Robust JSON parser: handles raw JSON, markdown code blocks, and partial JSON.
 */
function parseToolDecision(content: string): any {
    // Try direct parse first
    try {
        return JSON.parse(content);
    } catch {
        // Not direct JSON
    }

    // Try extracting from code blocks
    const codeBlockMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlockMatch?.[1]) {
        try {
            return JSON.parse(codeBlockMatch[1].trim());
        } catch {
            // Not valid JSON in code block
        }
    }

    // Try extracting any JSON object
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
        try {
            return JSON.parse(jsonMatch[0]);
        } catch {
            // Last resort: try to fix common issues
            try {
                // Remove trailing commas
                const fixed = jsonMatch[0].replace(/,\s*([}\]])/g, "$1");
                return JSON.parse(fixed);
            } catch {
                // Give up on JSON parsing
            }
        }
    }

    // Fallback: treat entire content as final answer
    return {
        thought: "",
        tool_calls: [],
        final_answer: content,
    };
}
