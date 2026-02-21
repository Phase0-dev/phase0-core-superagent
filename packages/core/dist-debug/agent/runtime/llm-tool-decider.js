import { buildSystemPrompt } from "./system-prompt.js";
export class LLMToolDecider {
    llm;
    constructor(llm) {
        this.llm = llm;
    }
    async decide(params) {
        const { projectRoot, prompt, context, sessionHistory, skills } = params;
        // 1. Build System Prompt
        const systemPrompt = buildSystemPrompt({
            skills,
            projectRoot,
            toolCallStyle: "verbose"
        });
        // 2. Format history
        const historyText = sessionHistory
            .slice(-10)
            .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
            .join("\n");
        // 3. Construct user message with context and task
        const userContent = [
            `Context:\n${context}`,
            `\nSession History:\n${historyText}`,
            `\nTask: ${prompt}`
        ].join("\n");
        const messages = [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent },
        ];
        // 4. Call LLM
        try {
            const completion = await this.llm.chat(messages, { jsonMode: true });
            const content = completion.choices[0]?.message?.content;
            if (!content) {
                throw new Error("Empty response from LLM");
            }
            // 5. Parse JSON
            let parsed;
            try {
                parsed = JSON.parse(content);
            }
            catch (e) {
                const match = content.match(/\{[\s\S]*\}/);
                if (match) {
                    parsed = JSON.parse(match[0]);
                }
                else {
                    throw new Error("Invalid JSON response from LLM");
                }
            }
            // 6. Map to ToolDeciderResult
            const toolCalls = Array.isArray(parsed.tool_calls)
                ? parsed.tool_calls.map((c) => ({
                    toolId: c.name,
                    input: c.arguments || {},
                }))
                : [];
            const done = !!parsed.final_answer || toolCalls.length === 0;
            return {
                toolCalls,
                continueReasoning: parsed.thought,
                done,
                finalText: parsed.final_answer,
            };
        }
        catch (err) {
            console.error("LLM Tool Decider Error:", err);
            return {
                toolCalls: [],
                continueReasoning: "Error in tool decider: " + (err instanceof Error ? err.message : String(err)),
                done: true,
                finalText: "I encountered an error while thinking. Please check the logs.",
            };
        }
    }
}
//# sourceMappingURL=llm-tool-decider.js.map