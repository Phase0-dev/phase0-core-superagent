import { Command } from "commander";
import { registerSemanticCommands, SemanticCommandDef } from "../dispatcher.js";

const commands: SemanticCommandDef[] = [
    {
        name: "list-memory",
        description: "Enumerate all memory entries with tags, timestamps, and origin",
        category: "MEMORY",
        tier: 1,
        template: "Use the memory tools to list ALL stored long-term memories with their metadata."
    },
    {
        name: "query-memory",
        description: "Retrieves memory entries relevant to a specific task or prompt",
        category: "MEMORY",
        tier: 1,
        template: "Search the memory for the following query. Return relevant results: {{input}}"
    },
    {
        name: "compress-memory",
        description: "Intelligently compacts short-term into long-term memory",
        category: "MEMORY",
        tier: 2,
        template: "Review the current short-term conversation/session history and compress key facts into long-term memory."
    },
    {
        name: "retrieve-short-term",
        description: "Returns last N entries for current active working set",
        category: "MEMORY",
        tier: 1,
        template: "Show the recent short-term history and working set files. Context: {{input}}"
    },
    {
        name: "retrieve-long-term",
        description: "Fetches structured long-term facts, decisions, open tasks",
        category: "MEMORY",
        tier: 1,
        template: "Retrieve structured long-term memories (facts, decisions, tasks) related to: {{input}}"
    },
];

export function registerMemoryCommands(program: Command) {
    registerSemanticCommands(program, commands);

    // Aliases can be manually added if needed, but semantic dispatcher covers the core spec.
    // e.g. memory-map is handled in System commands.
}
