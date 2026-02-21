/**
 * Adaptive Reflection: LLM-driven + heuristic reflection for run termination.
 *
 * OpenClaw-aligned mandatory reflection:
 *   - Evaluates goal completion, missing info, tool misuse, stalled reasoning
 *   - Triggers re-planning when goals are incomplete
 *   - Provides confidence score and structured assessment
 *   - Heuristic fallback when LLM is unavailable
 *
 * Key rule: Tier 2 MUST reflect before termination. No silent exits.
 */

import type { LLMProvider, ChatMessage } from "../../llm/provider.js";
import type { PhaseZeroConfig } from "../../config/schema.js";
import type { StepLogEntry } from "../types.js";

// Re-export ReflectionResult from types
export type { ReflectionResult } from "../types.js";
import type { ReflectionResult } from "../types.js";

// ─── Reflection Parameters ──────────────────────────────────────────────────

export interface PerformReflectionParams {
    prompt: string;
    output: string;
    steps: StepLogEntry[];
    llmProvider?: LLMProvider;
    config: PhaseZeroConfig;
    metadata?: {
        stepCount: number;
        tokensUsed: number;
        toolCallCount: number;
    };
    /** Remaining token budget; reflection should consider wrapping up when low. */
    remainingBudget?: number;
}

// ─── Main Reflection ─────────────────────────────────────────────────────────

export async function performReflection(
    params: PerformReflectionParams,
): Promise<ReflectionResult> {
    const { prompt, output, steps, llmProvider, config, metadata, remainingBudget } = params;

    // Try LLM reflection first
    if (llmProvider) {
        try {
            return await llmReflection(prompt, output, steps, llmProvider, metadata, remainingBudget);
        } catch (err) {
            console.warn(
                "LLM reflection failed, falling back to heuristic:",
                err instanceof Error ? err.message : String(err),
            );
        }
    }

    // Heuristic fallback (remainingBudget influences heuristic via metadata)
    return heuristicReflection(prompt, output, steps, metadata, remainingBudget);
}

// ─── LLM Reflection ─────────────────────────────────────────────────────────

async function llmReflection(
    prompt: string,
    output: string,
    steps: StepLogEntry[],
    llmProvider: LLMProvider,
    metadata?: PerformReflectionParams["metadata"],
    remainingBudget?: number,
): Promise<ReflectionResult> {
    // Build step summary (capped to avoid token waste)
    const stepSummary = steps
        .slice(-5) // Only last 5 steps for reflection
        .map((s) => {
            const tools = s.toolCalls
                .map((t) => `${t.toolId}${t.error ? ` (error: ${t.error.slice(0, 100)})` : ""}`)
                .join(", ");
            const results = s.toolResults
                .map((r) => {
                    if (r.error) return `Error: ${r.error.slice(0, 100)}`;
                    const outStr = typeof r.output === "string" ? r.output : JSON.stringify(r.output);
                    return outStr?.slice(0, 200) || "(no output)";
                })
                .join("; ");
            return `Step ${s.stepIndex}: Tools=[${tools}] Results=[${results}]`;
        })
        .join("\n");

    const reflectionPrompt = `You are a quality assurance reviewer. Evaluate the following agent execution.

## Original Task
${prompt.slice(0, 1000)}

## Steps Taken (last 5)
${stepSummary || "(no steps)"}

## Agent's Final Output
${output.slice(0, 2000)}

## Execution Metadata
- Steps taken: ${metadata?.stepCount ?? steps.length}
- Tokens used: ${metadata?.tokensUsed ?? "unknown"}
- Tool calls made: ${metadata?.toolCallCount ?? "unknown"}
${remainingBudget !== undefined && remainingBudget >= 0 ? `- **Remaining token budget: ${remainingBudget}** (if low, prefer wrapping up over re-planning)` : ""}

## Your Assessment
Respond in valid JSON with these fields:
{
  "goalCompleted": boolean,    // Is the original task fully accomplished?
  "shouldReplan": boolean,     // Should the agent try a different approach?
  "accomplishments": string,   // What was successfully done
  "gaps": string,              // What is still missing or incomplete
  "newStrategy": string,       // If shouldReplan, what new approach to try (or empty)
  "confidence": number,        // 0.0 to 1.0 confidence in goal completion
  "stalledReasoning": boolean, // Was the agent stuck in circular reasoning?
  "toolMisuse": boolean,       // Were tools used incorrectly or unnecessarily?
  "missingInfo": boolean       // Does the agent lack information to complete the task?
}`;

    const messages: ChatMessage[] = [
        {
            role: "system",
            content:
                "You are a reflection evaluator. Analyze agent execution and return structured JSON assessment. Be honest and precise. Only set goalCompleted=true if the task is genuinely complete.",
        },
        { role: "user", content: reflectionPrompt },
    ];

    const completion = await llmProvider.chat(messages, { jsonMode: true });
    const content = completion.choices?.[0]?.message?.content;

    if (!content) {
        throw new Error("Empty reflection response from LLM");
    }

    // Parse JSON from response
    let parsed: any;
    try {
        parsed = JSON.parse(content);
    } catch {
        // Try to extract JSON from markdown code blocks
        const match = content.match(/\{[\s\S]*\}/);
        if (match) {
            parsed = JSON.parse(match[0]);
        } else {
            throw new Error("Could not parse reflection JSON");
        }
    }

    return {
        goalCompleted: !!parsed.goalCompleted,
        shouldReplan: !!parsed.shouldReplan,
        accomplishments: String(parsed.accomplishments || ""),
        gaps: String(parsed.gaps || ""),
        newStrategy: parsed.newStrategy ? String(parsed.newStrategy) : undefined,
        confidence: typeof parsed.confidence === "number"
            ? Math.max(0, Math.min(1, parsed.confidence))
            : 0.5,
        rawReflection: content,
        stalledReasoning: !!parsed.stalledReasoning,
        toolMisuse: !!parsed.toolMisuse,
        missingInfo: !!parsed.missingInfo,
    };
}

// ─── Heuristic Reflection ────────────────────────────────────────────────────

function heuristicReflection(
    prompt: string,
    output: string,
    steps: StepLogEntry[],
    metadata?: PerformReflectionParams["metadata"],
    remainingBudget?: number,
): ReflectionResult {
    const promptLower = prompt.toLowerCase();
    const outputLower = (output || "").toLowerCase();

    // Check for errors in steps
    const errorCount = steps.reduce(
        (count, s) => count + s.toolResults.filter((r) => r.error).length,
        0,
    );
    const totalToolCalls = steps.reduce(
        (count, s) => count + s.toolCalls.length,
        0,
    );

    // Assess stalled reasoning: same reasoning text repeated
    let stalledReasoning = false;
    if (steps.length >= 3) {
        const lastThreeReasonings = steps.slice(-3).map((s) => s.reasoning).filter(Boolean);
        if (lastThreeReasonings.length >= 3) {
            const unique = new Set(lastThreeReasonings);
            if (unique.size === 1) stalledReasoning = true;
        }
    }

    // Assess tool misuse: high error ratio
    const toolMisuse = totalToolCalls > 0 && errorCount / totalToolCalls > 0.5;

    // Check for explicit failure indicators in output
    const failureIndicators = [
        "error", "failed", "could not", "unable to", "not found",
        "permission denied", "timeout", "i cannot", "i'm unable",
    ];
    const hasFailureIndicators = failureIndicators.some((f) => outputLower.includes(f));

    // Check for completion indicators
    const completionIndicators = [
        "done", "complete", "finished", "created", "updated", "modified",
        "successfully", "here is", "here's", "the result",
    ];
    const hasCompletionIndicators = completionIndicators.some((c) => outputLower.includes(c));

    // Simple keyword overlap between prompt and output
    const promptWords = new Set(promptLower.split(/\s+/).filter((w) => w.length > 3));
    const outputWords = new Set(outputLower.split(/\s+/).filter((w) => w.length > 3));
    let overlap = 0;
    for (const w of promptWords) {
        if (outputWords.has(w)) overlap++;
    }
    const overlapRatio = promptWords.size > 0 ? overlap / promptWords.size : 0;

    // Confidence calculation
    let confidence = 0.5;
    if (hasCompletionIndicators) confidence += 0.2;
    if (hasFailureIndicators) confidence -= 0.3;
    if (stalledReasoning) confidence -= 0.2;
    if (toolMisuse) confidence -= 0.2;
    if (overlapRatio > 0.3) confidence += 0.1;
    if (output.length > 100) confidence += 0.1;
    if (errorCount === 0 && totalToolCalls > 0) confidence += 0.15;
    confidence = Math.max(0, Math.min(1, confidence));

    const goalCompleted = confidence >= 0.6 && !hasFailureIndicators && !stalledReasoning;
    // Budget-aware: avoid re-planning when token budget is low
    const budgetLow = remainingBudget !== undefined && remainingBudget > 0 && remainingBudget < 2000;
    const shouldReplan =
        !goalCompleted &&
        steps.length < 8 &&
        !stalledReasoning &&
        !budgetLow;

    return {
        goalCompleted,
        shouldReplan,
        accomplishments: hasCompletionIndicators
            ? "Agent reported task completion"
            : `Agent ran ${steps.length} steps with ${totalToolCalls} tool calls`,
        gaps: hasFailureIndicators
            ? "Output contains failure indicators"
            : stalledReasoning
                ? "Agent reasoning appears stalled"
                : goalCompleted
                    ? ""
                    : "Goal completion uncertain",
        newStrategy: shouldReplan
            ? "Try a different approach: review errors, adjust tool parameters, or break the task into smaller subtasks"
            : undefined,
        confidence,
        rawReflection: `Heuristic reflection: confidence=${confidence.toFixed(2)}, errors=${errorCount}/${totalToolCalls}, stalled=${stalledReasoning}, completion_signals=${hasCompletionIndicators}, failure_signals=${hasFailureIndicators}`,
        stalledReasoning,
        toolMisuse,
        missingInfo: false,
    };
}
