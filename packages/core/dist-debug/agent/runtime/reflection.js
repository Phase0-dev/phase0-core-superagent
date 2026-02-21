const REFLECTION_SYSTEM_PROMPT = `You are a reflection module for an AI agent runtime. Your job is to evaluate whether the agent has accomplished its goal.

You MUST respond with valid JSON matching this schema:
{
  "goalCompleted": boolean,
  "shouldReplan": boolean,
  "accomplishments": "string — what was successfully done",
  "gaps": "string — what is still missing or incomplete",
  "newStrategy": "string | null — if shouldReplan, describe the new approach",
  "confidence": number (0.0 to 1.0),
  "rawReflection": "string — your full reasoning"
}

Rules:
1. Be HONEST. If the task is incomplete, say so.
2. If tools failed repeatedly, note that pattern.
3. If the goal is ambitious (e.g. "refactor everything"), partial completion at high quality is acceptable — set goalCompleted=true with moderate confidence.
4. Only set shouldReplan=true if you believe a fundamentally different strategy could succeed where the current one failed.
5. Do NOT set shouldReplan=true if the maximum number of re-plans has already been reached.
6. confidence should reflect how certain you are that the goal was met:
   - 0.0-0.3: Likely failed
   - 0.3-0.6: Partial/uncertain
   - 0.6-0.8: Mostly done
   - 0.8-1.0: Confident success`;
const DEFAULT_REFLECTION = {
    goalCompleted: true,
    shouldReplan: false,
    accomplishments: "Run completed.",
    gaps: "",
    confidence: 0.5,
    rawReflection: "No LLM available for reflection; assuming complete.",
};
/**
 * Perform mandatory reflection before run termination.
 * Returns a ReflectionResult that may trigger re-plan.
 */
export async function performReflection(params) {
    const { llmProvider, originalPrompt, steps, finalOutput, replanCount, maxReplans, loopWarnings, tokensUsed, tokenBudget, } = params;
    if (!llmProvider?.isReady()) {
        return DEFAULT_REFLECTION;
    }
    // Build a concise summary of what happened
    const stepSummaries = steps.map((s, i) => {
        const toolNames = s.toolCalls.map((t) => t.toolId).join(", ");
        const errors = s.toolResults
            .filter((r) => r.error)
            .map((r) => r.error)
            .join("; ");
        return `Step ${i}: ${s.reasoning || "no reasoning"} | Tools: [${toolNames}] | Errors: ${errors || "none"} | Reflection: ${s.reflection || "none"}`;
    });
    const budgetInfo = tokenBudget > 0
        ? `Token budget: ${tokensUsed}/${tokenBudget} used`
        : `Tokens used: ${tokensUsed}`;
    const loopInfo = loopWarnings.length > 0
        ? `Loop warnings: ${loopWarnings.join("; ")}`
        : "No loop warnings.";
    const userMessage = `## Original Goal
${originalPrompt}

## Steps Taken (${steps.length} total)
${stepSummaries.join("\n")}

## Final Output
${finalOutput.slice(0, 2000)}

## Runtime Info
- Re-plans so far: ${replanCount}/${maxReplans}
- ${budgetInfo}
- ${loopInfo}

Evaluate whether the goal has been accomplished. If replanCount >= maxReplans, do NOT suggest replanning.`;
    try {
        const completion = await llmProvider.chat([
            { role: "system", content: REFLECTION_SYSTEM_PROMPT },
            { role: "user", content: userMessage },
        ], { jsonMode: true });
        const content = completion.choices[0]?.message?.content;
        if (!content) {
            return { ...DEFAULT_REFLECTION, rawReflection: "Empty LLM response." };
        }
        let parsed;
        try {
            parsed = JSON.parse(content);
        }
        catch {
            const match = content.match(/\{[\s\S]*\}/);
            if (match) {
                parsed = JSON.parse(match[0]);
            }
            else {
                return {
                    ...DEFAULT_REFLECTION,
                    rawReflection: `Failed to parse: ${content.slice(0, 500)}`,
                };
            }
        }
        const result = {
            goalCompleted: Boolean(parsed.goalCompleted),
            shouldReplan: Boolean(parsed.shouldReplan) && replanCount < maxReplans,
            accomplishments: typeof parsed.accomplishments === "string"
                ? parsed.accomplishments
                : "",
            gaps: typeof parsed.gaps === "string" ? parsed.gaps : "",
            newStrategy: typeof parsed.newStrategy === "string" ? parsed.newStrategy : undefined,
            confidence: typeof parsed.confidence === "number"
                ? Math.max(0, Math.min(1, parsed.confidence))
                : 0.5,
            rawReflection: typeof parsed.rawReflection === "string"
                ? parsed.rawReflection
                : content.slice(0, 1000),
        };
        // Safety: don't replan if circuit breaker or critical loop was hit
        if (loopWarnings.some((w) => w.includes("CRITICAL") || w.includes("circuit breaker"))) {
            result.shouldReplan = false;
        }
        return result;
    }
    catch (err) {
        return {
            ...DEFAULT_REFLECTION,
            rawReflection: `Reflection error: ${err instanceof Error ? err.message : String(err)}`,
        };
    }
}
/**
 * Perform a lightweight reflection without LLM (fallback).
 * Uses heuristics based on step results.
 */
export function performHeuristicReflection(steps, loopWarnings) {
    const totalTools = steps.reduce((sum, s) => sum + s.toolResults.length, 0);
    const failedTools = steps.reduce((sum, s) => sum + s.toolResults.filter((r) => r.error).length, 0);
    const successRate = totalTools > 0 ? (totalTools - failedTools) / totalTools : 0;
    const hasLoopWarnings = loopWarnings.length > 0;
    const hasCriticalLoop = loopWarnings.some((w) => w.includes("CRITICAL"));
    let confidence = successRate * 0.7;
    if (hasLoopWarnings)
        confidence -= 0.2;
    if (hasCriticalLoop)
        confidence = Math.min(confidence, 0.1);
    confidence = Math.max(0, Math.min(1, confidence));
    return {
        goalCompleted: confidence >= 0.5 && !hasCriticalLoop,
        shouldReplan: false, // Heuristic can't generate a new strategy
        accomplishments: `Executed ${totalTools} tool calls with ${Math.round(successRate * 100)}% success rate.`,
        gaps: failedTools > 0
            ? `${failedTools} tool calls failed.`
            : hasLoopWarnings
                ? "Loop patterns detected."
                : "",
        confidence,
        rawReflection: `Heuristic reflection: ${totalTools} tools, ${failedTools} failures, ${loopWarnings.length} loop warnings.`,
    };
}
//# sourceMappingURL=reflection.js.map