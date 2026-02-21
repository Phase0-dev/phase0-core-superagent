/**
 * Tool decider: produces tool calls and done/finalText. Default implementation is heuristic;
 * replace with an LLM-driven decider for model-driven tool selection (Open Claw-level).
 */
import type { ToolDecider, StepLogEntry } from "../types.js";

/** If last step had tool calls and all failed, avoid retrying same step indefinitely. */
function lastStepAllFailed(previousSteps: StepLogEntry[]): boolean {
  const last = previousSteps[previousSteps.length - 1];
  if (!last?.toolResults?.length) return false;
  return last.toolResults.every((r) => r.error != null);
}

/**
 * Heuristic decider: keyword-based tool selection; considers previous step errors and step count.
 * Use a custom ToolDecider (e.g. LLM that returns structured tool_calls) for production.
 */
export const heuristicToolDecider: ToolDecider = {
  async decide(params) {
    const { prompt, enabledSkillIds, previousSteps } = params;
    if (lastStepAllFailed(previousSteps)) {
      return {
        toolCalls: [],
        continueReasoning: "Previous step had only tool errors; stopping to avoid loop.",
        done: true,
        finalText: undefined,
      };
    }

    const lower = prompt.toLowerCase();
    const calls: Array<{ toolId: string; input: { prompt: string; options?: Record<string, unknown> } }> = [];

    if (enabledSkillIds.includes("code-generation") && /code|implement|write|generate|function|class/.test(lower)) {
      calls.push({ toolId: "code-generation", input: { prompt } });
    }
    if (enabledSkillIds.includes("documentation") && /doc|readme|comment|explain|document/.test(lower)) {
      calls.push({ toolId: "documentation", input: { prompt } });
    }
    if (enabledSkillIds.includes("github-workflow") && /github|workflow|ci|action/.test(lower)) {
      calls.push({ toolId: "github-workflow", input: { prompt } });
    }
    if (calls.length === 0 && enabledSkillIds.length > 0) {
      calls.push({ toolId: enabledSkillIds[0], input: { prompt } });
    }

    const alreadyDidEnough = previousSteps.length >= 2;
    const done = calls.length === 0 || alreadyDidEnough;

    return {
      toolCalls: calls,
      continueReasoning: done ? undefined : "Executing tools for this step.",
      done,
      finalText: done && calls.length === 0 ? undefined : undefined,
    };
  },
};
