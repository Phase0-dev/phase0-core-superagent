/**
 * Execution Plan: explicit planning artifact before tool execution.
 *
 * Section 5 — Reflection & Planning Upgrade:
 *   - Multi-step strategy object
 *   - Confidence scoring
 *   - Tool-call justification field
 *   - Failure recovery strategy
 *   - Triggers memory store on completed goals
 *   - Detects hallucinated tool results
 */

import type { LLMProvider, ChatMessage } from "../../llm/provider.js";
import type { StepLogEntry } from "../types.js";

// ─── Plan Types ──────────────────────────────────────────────────────────────

export interface PlanStep {
    /** Short description of what to do. */
    action: string;
    /** Which tool(s) might be used. */
    toolHints?: string[];
    /** Why this step is needed. */
    justification?: string;
    /** What to do if this step fails. */
    fallback?: string;
    /** Expected output/outcome. */
    expectedOutcome?: string;
}

export interface ExecutionPlan {
    /** Overall strategy summary. */
    strategy: string;
    /** Ordered steps to execute. */
    steps: PlanStep[];
    /** Pre-execution confidence (0-1). */
    confidence: number;
    /** Failure recovery approach for the whole plan. */
    failureRecovery: string;
    /** Estimated total tool calls. */
    estimatedToolCalls: number;
    /** Raw plan text from LLM. */
    rawPlan: string;
    /** Timestamp of plan creation. */
    createdAt: string;
}

// ─── Plan Generation ─────────────────────────────────────────────────────────

export async function generateExecutionPlan(
    prompt: string,
    context: string,
    availableTools: string[],
    llmProvider: LLMProvider,
): Promise<ExecutionPlan> {
    const planPrompt = `You are a planning assistant. Create an execution plan for the following task.

## Task
${prompt.slice(0, 2000)}

## Available Context (summary)
${context.slice(0, 1000)}

## Available Tools
${availableTools.join(", ")}

## Instructions
Create a structured execution plan. Respond with valid JSON:
{
  "strategy": "Brief overall approach description",
  "steps": [
    {
      "action": "What to do",
      "toolHints": ["tool1", "tool2"],
      "justification": "Why this step",
      "fallback": "What if it fails",
      "expectedOutcome": "Expected result"
    }
  ],
  "confidence": 0.0-1.0,
  "failureRecovery": "Overall fallback approach",
  "estimatedToolCalls": number
}

Be concise. Max 8 steps. Be realistic about confidence.`;

    const messages: ChatMessage[] = [
        {
            role: "system",
            content: "You are a planning assistant. Return only valid JSON, no markdown.",
        },
        { role: "user", content: planPrompt },
    ];

    try {
        const completion = await llmProvider.chat(messages, { jsonMode: true });
        const content = completion.choices?.[0]?.message?.content;

        if (!content) {
            return createFallbackPlan(prompt, availableTools);
        }

        let parsed: any;
        try {
            parsed = JSON.parse(content);
        } catch {
            const match = content.match(/\{[\s\S]*\}/);
            if (match) {
                parsed = JSON.parse(match[0]);
            } else {
                return createFallbackPlan(prompt, availableTools);
            }
        }

        return {
            strategy: String(parsed.strategy || "Execute task directly"),
            steps: Array.isArray(parsed.steps)
                ? parsed.steps.map((s: any) => ({
                    action: String(s.action || ""),
                    toolHints: Array.isArray(s.toolHints) ? s.toolHints : [],
                    justification: s.justification ? String(s.justification) : undefined,
                    fallback: s.fallback ? String(s.fallback) : undefined,
                    expectedOutcome: s.expectedOutcome ? String(s.expectedOutcome) : undefined,
                }))
                : [],
            confidence: typeof parsed.confidence === "number"
                ? Math.max(0, Math.min(1, parsed.confidence))
                : 0.5,
            failureRecovery: String(parsed.failureRecovery || "Retry with simpler approach"),
            estimatedToolCalls: typeof parsed.estimatedToolCalls === "number"
                ? parsed.estimatedToolCalls
                : 0,
            rawPlan: content,
            createdAt: new Date().toISOString(),
        };
    } catch {
        return createFallbackPlan(prompt, availableTools);
    }
}

function createFallbackPlan(prompt: string, tools: string[]): ExecutionPlan {
    return {
        strategy: "Direct execution: analyze task and apply relevant tools",
        steps: [
            {
                action: "Analyze the task and available context",
                justification: "Understanding before acting",
            },
            {
                action: "Execute primary task using available tools",
                toolHints: tools.slice(0, 3),
                fallback: "Simplify approach and retry",
            },
        ],
        confidence: 0.4,
        failureRecovery: "Break task into smaller sub-tasks",
        estimatedToolCalls: 2,
        rawPlan: "(fallback plan — LLM planning unavailable)",
        createdAt: new Date().toISOString(),
    };
}

// ─── Hallucination Detection ─────────────────────────────────────────────────

/**
 * Detect potentially hallucinated tool results.
 * Checks for suspicious patterns in tool output vs expectations.
 */
export function detectHallucinatedResults(steps: StepLogEntry[]): string[] {
    const warnings: string[] = [];

    for (const step of steps) {
        for (const result of step.toolResults) {
            if (!result.output) continue;
            const out = typeof result.output === "string"
                ? result.output
                : JSON.stringify(result.output);

            // Suspicious pattern: tool "succeeded" but output looks like raw LLM text
            if (
                result.error === undefined &&
                out.length > 100 &&
                (
                    out.includes("I would suggest") ||
                    out.includes("Here's an example") ||
                    out.includes("I'll create") ||
                    out.includes("Let me explain")
                )
            ) {
                warnings.push(
                    `Step ${step.stepIndex}, tool "${result.toolId}": Output resembles LLM prose rather than tool output. Possible hallucination.`
                );
            }

            // Suspicious pattern: file path references to non-standard locations
            if (
                out.includes("/dev/null") ||
                out.includes("C:\\Windows\\System32") ||
                out.match(/\/tmp\/[a-z0-9]{20,}/i)
            ) {
                warnings.push(
                    `Step ${step.stepIndex}, tool "${result.toolId}": Output references suspicious system paths.`
                );
            }
        }
    }

    return warnings;
}

// ─── Memory Store on Goal Completion ─────────────────────────────────────────

/**
 * Generate a memory-worthy summary of completed goals for long-term storage.
 */
export function extractCompletionMemory(
    prompt: string,
    output: string,
    confidence: number,
): { content: string; tags: string[] } | null {
    if (confidence < 0.7) return null;
    if (output.length < 20) return null;

    const summary = `Completed: ${prompt.slice(0, 200)}. Outcome: ${output.slice(0, 300)}`;
    const tags = ["completed-goal", "auto-stored"];

    // Extract key terms from prompt
    const words = prompt.toLowerCase().split(/\s+/).filter(w => w.length > 4);
    const unique = [...new Set(words)].slice(0, 5);
    tags.push(...unique);

    return { content: summary, tags };
}
