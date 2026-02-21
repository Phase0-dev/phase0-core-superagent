import { Command } from "commander";
import { registerSemanticCommands, SemanticCommandDef } from "../dispatcher.js";

const commands: SemanticCommandDef[] = [
    {
        name: "plan",
        description: "Generate hierarchical task plan",
        category: "STRATEGY",
        tier: 2,
        template: "Create a detailed step-by-step plan for the following objective. Do not execute, only plan: {{input}}"
    },
    {
        name: "decompose",
        description: "Break large prompts/tasks into token-efficient steps",
        category: "STRATEGY",
        tier: 1,
        template: "Decompose this complex task into small, efficient, atomic steps: {{input}}"
    },
    {
        name: "evaluate-risk",
        description: "Integrate memory and context to evaluate execution safety",
        category: "STRATEGY",
        tier: 1,
        template: "Evaluate the execution safety and risks of the following action against stored memory and policy: {{input}}"
    },
    {
        name: "optimize-strategy",
        description: "Improve multi-step plan efficiency",
        category: "STRATEGY",
        tier: 1,
        template: "Review the current plan/strategy and optimize it for token efficiency and speed. Context: {{input}}"
    },
    {
        name: "multi-step-task",
        description: "Triggers Tier 2 full agent loop with sub-agent recursion",
        category: "STRATEGY",
        tier: 2,
        template: "Execute the following complex task using full recursive agent capabilities and reflection: {{input}}"
    }
];

export function registerStrategyCommands(program: Command) {
    registerSemanticCommands(program, commands);
}
