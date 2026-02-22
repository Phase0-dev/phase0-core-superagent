import { SkillDescriptor, SkillRunArgs } from "../registry/types.js";
import { MemoryManager } from "../../agent/memory/manager.js";

/**
 * Advanced Memory Tools for PhaseZero.
 * Allows the agent to persistently store and retrieve information.
 */

/** Get the memory manager — prefer the shared one from runtime, fall back to creating a new one. */
function getMemoryManager(args: SkillRunArgs): MemoryManager {
    if (args.memoryManager) return args.memoryManager;
    return new MemoryManager(args.projectRoot, args.llmProvider);
}

export const memoryStore: SkillDescriptor = {
    id: "memory_store",
    name: "Store Memory",
    description: "Persistently store a fact, decision, or insight for long-term recall.",
    group: "core",
    riskLevel: "safe", // It's just memory
    schema: {
        type: "object",
        properties: {
            content: {
                type: "string",
                description: "The information to store. Be concise and specific.",
            },
            tags: {
                type: "string",
                description: "Comma-separated tags for categorization (e.g., 'preference, decision, architecture').",
            },
            type: {
                type: "string",
                enum: ["fact", "decision", "insight", "preference"],
                description: "Type of memory.",
            },
        },
        required: ["content"],
    },
    run: async (args) => {
        const content = args.options?.content as string;
        const tagsRaw = (args.options?.tags as string) || "";
        const type = (args.options?.type as any) || "fact";
        const tags = tagsRaw.split(",").map((t) => t.trim()).filter((t) => t);

        const memory = getMemoryManager(args);
        await memory.initialize();

        const id = await memory.store(content, tags, type);

        return {
            ok: true,
            output: `Memory stored successfully. ID: ${id}`,
            usage: {
                tokens: 0,
            }
        };
    },
};

export const memorySearch: SkillDescriptor = {
    id: "memory_search",
    name: "Search Memory",
    description: "Search long-term memory using semantic (vector) similarity and/or keywords.",
    group: "core",
    riskLevel: "safe",
    schema: {
        type: "object",
        properties: {
            query: {
                type: "string",
                description: "The search query (concept, keyword, or question).",
            },
            limit: {
                type: "number",
                description: "Max number of results (default 5).",
            },
        },
        required: ["query"],
    },
    run: async (args) => {
        const query = args.options?.query as string;
        const limit = Number(args.options?.limit || 5);

        const memory = getMemoryManager(args);
        await memory.initialize();

        const results = await memory.search(query, limit);

        if (results.length === 0) {
            return {
                ok: true,
                output: "No relevant memories found.",
            };
        }

        const formatted = results
            .map((r) => `[ID: ${r.id}] (${r.type}) ${r.content} (score: ${r.score.toFixed(2)})`)
            .join("\n");

        return {
            ok: true,
            output: formatted,
        };
    },
};

export const memoryForget: SkillDescriptor = {
    id: "memory_forget",
    name: "Forget Memory",
    description: "Delete a specific memory by ID. Use with caution.",
    group: "core",
    riskLevel: "side-effect", // Deletes data
    schema: {
        type: "object",
        properties: {
            id: {
                type: "string",
                description: "The ID of the memory entry to delete.",
            },
        },
        required: ["id"],
    },
    run: async (args) => {
        const id = args.options?.id as string;
        const memory = getMemoryManager(args);
        await memory.initialize();
        const success = await memory.delete(id);

        return {
            ok: success,
            output: success ? `Memory ${id} deleted.` : `Memory ${id} not found or could not be deleted.`,
        };
    }
};

export const memoryTools = [memoryStore, memorySearch, memoryForget];

