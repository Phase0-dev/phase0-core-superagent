import { Command } from "commander";
import { registerSemanticCommands, SemanticCommandDef } from "../dispatcher.js";

const commands: SemanticCommandDef[] = [
    {
        name: "analyze-data",
        description: "Inspect datasets, code, or config files for patterns",
        category: "ANALYSIS",
        tier: 2,
        template: "Analyze the following data/code for patterns, inconsistencies, and issues: {{input}}"
    },
    {
        name: "simulate",
        description: "Run code/system simulations without side effects",
        category: "ANALYSIS",
        tier: 2,
        template: "Simulate the execution or behavior of the following logic/scenario. Predict outcomes without modifying state: {{input}}"
    },
    {
        name: "predict",
        description: "Model-driven forecast for system behavior",
        category: "ANALYSIS",
        tier: 1,
        template: "Predict the outcome or potential issues for the following: {{input}}"
    },
    {
        name: "audit",
        description: "Inspect agent decisions, memory logs, and tool execution",
        category: "ANALYSIS",
        tier: 2,
        template: "Audit the execution logs or memory for anomalies. Context: {{input}}"
    },
    {
        name: "risk-assessment",
        description: "Evaluate multi-step plan feasibility and risk",
        category: "ANALYSIS",
        tier: 1,
        template: "Assess the risk level of the following plan or operation. Identify potential failure points: {{input}}"
    }
];

export function registerAnalysisCommands(program: Command) {
    registerSemanticCommands(program, commands);
}
