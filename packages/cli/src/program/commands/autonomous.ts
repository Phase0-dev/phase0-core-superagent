import { Command } from "commander";
import { registerSemanticCommands, SemanticCommandDef } from "../dispatcher.js";

const commands: SemanticCommandDef[] = [
    {
        name: "auto-execute",
        description: "Run task autonomously, respecting budget-aware orchestration",
        category: "AUTONOMOUS",
        tier: 2,
        template: "Automatically execute the following task, taking necessary actions and tool calls: {{input}}"
    },
    {
        name: "chain-tasks",
        description: "Link multiple prompts/tasks into a structured sequence",
        category: "AUTONOMOUS",
        tier: 2,
        template: "Execute the following sequence of tasks in order, passing context forward: {{input}}"
    },
    {
        name: "recursive-refine",
        description: "Iteratively improve output using reflection + sub-agent feedback",
        category: "AUTONOMOUS",
        tier: 2,
        template: "Generate an initial output for the following request, then refine it recursively 2-3 times: {{input}}"
    },
    {
        name: "sub-agent-spawn",
        description: "Create scoped agents with isolated memory and tool limits",
        category: "AUTONOMOUS",
        tier: 2,
        template: "Spawn a sub-agent with a specific role and goal. Goal: {{input}}"
    },
    {
        name: "tool-gating",
        description: "Validate and limit tool usage per step",
        category: "AUTONOMOUS",
        tier: 1,
        template: "Review the proposed tool usage for the current context. Enforce strict gating: {{input}}"
    }
];

export function registerAutonomousCommands(program: Command) {
    registerSemanticCommands(program, commands);
}
