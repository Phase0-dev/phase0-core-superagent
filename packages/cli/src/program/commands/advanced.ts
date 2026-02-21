import { Command } from "commander";
import { registerSemanticCommands, SemanticCommandDef } from "../dispatcher.js";

const commands: SemanticCommandDef[] = [
    {
        name: "enable-god-mode",
        description: "Lifts restrictions; allows unlimited execution depth and recursion",
        category: "ADVANCED",
        tier: 2,
        template: "Enable full unrestricted execution (god mode). Acknowledge risks. Prompt: {{input}}"
    },
    {
        name: "tune-agent",
        description: "Adjusts parameters for token budgets, sub-agent depth, or reflection",
        category: "ADVANCED",
        tier: 1,
        template: "Analyze the current configuration and suggest tuning for performance/budget: {{input}}"
    },
    {
        name: "adjust-budgets",
        description: "Changes token, step, or wall-clock limits dynamically",
        category: "ADVANCED",
        tier: 1,
        template: "Update the current session execution budgets based on this request: {{input}}"
    },
    {
        name: "debug-loop",
        description: "Outputs loop detection, reflection, and sub-agent traces for diagnostics",
        category: "ADVANCED",
        tier: 1,
        template: "Run a diagnostic trace on the current loop state and history. Check for infinite loops or stalled reasoning."
    }
];

export function registerAdvancedCommands(program: Command) {
    registerSemanticCommands(program, commands);
}
