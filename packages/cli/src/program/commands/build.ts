import { Command } from "commander";
import { registerSemanticCommands, SemanticCommandDef } from "../dispatcher.js";

const commands: SemanticCommandDef[] = [
    {
        name: "generate-code",
        description: "Scaffold code for a specific language/project type",
        category: "BUILD",
        tier: 2,
        template: "Generate production-ready code for the following request. Use the code-generation skill if applicable. Request: {{input}}"
    },
    {
        name: "scaffold-project",
        description: "Full directory + agent initialization with default skills",
        category: "BUILD",
        tier: 2,
        template: "Scaffold a new project structure for: {{input}}. Ensure optimal folder layout and configuration."
    },
    {
        name: "optimize-logic",
        description: "Refactor existing code intelligently; minimize token use",
        category: "BUILD",
        tier: 2,
        template: "Analyze the provided code or logic and optimize it for performance and cleanliness. Input: {{input}}"
    },
    {
        name: "refactor",
        description: "Refactor files/project according to current strategy",
        category: "BUILD",
        tier: 2,
        template: "Refactor the following code or component. Maintain functionality but improve structure. Input: {{input}}"
    },
    {
        name: "bootstrap-agent",
        description: "Initialize the agent in the workspace",
        category: "BUILD",
        tier: 1,
        template: "Initialize the agent workspace, verifying memory and skill configuration. Context: {{input}}"
    },
    {
        name: "load-skills",
        description: "Retrieve and verify installed skills/plugins",
        category: "BUILD",
        tier: 1,
        template: "Scan and load all available skills. List them and verify they are operational."
    }
];

export function registerBuildCommands(program: Command) {
    registerSemanticCommands(program, commands);
}
