import fs from "node:fs/promises";
import path from "node:path";
import { ensureMemoryDir } from "../memory/storage.js";

const TOOL_LOGS_FILENAME = "tool-calls.jsonl";

export interface ToolRegistryEntry {
    toolId: string;
    timestamp: string;
    durationMs: number;
    ok: boolean;
    error?: string;
    inputHash?: string;
    sessionId?: string;
    tokensUsed?: number;
}

export class ToolRegistry {
    private projectRoot: string;
    private filePath: string;

    constructor(projectRoot: string) {
        this.projectRoot = projectRoot;
        this.filePath = path.join(projectRoot, ".phasezero", "memory", TOOL_LOGS_FILENAME);
    }

    async log(entry: ToolRegistryEntry): Promise<void> {
        await ensureMemoryDir(this.projectRoot);
        const line = JSON.stringify(entry) + "\n";
        try {
            await fs.appendFile(this.filePath, line, "utf-8");
        } catch (err) {
            console.error("Failed to log tool call:", err);
        }
    }

    async getStats(toolId: string): Promise<{ count: number; errorRate: number; avgDuration: number }> {
        try {
            const raw = await fs.readFile(this.filePath, "utf-8");
            const lines = raw.split("\n").filter(Boolean);
            let count = 0;
            let errors = 0;
            let totalDuration = 0;

            for (const line of lines) {
                try {
                    const e = JSON.parse(line) as ToolRegistryEntry;
                    if (e.toolId === toolId) {
                        count++;
                        if (!e.ok) errors++;
                        totalDuration += e.durationMs || 0;
                    }
                } catch { }
            }

            if (count === 0) return { count: 0, errorRate: 0, avgDuration: 0 };

            return {
                count,
                errorRate: errors / count,
                avgDuration: totalDuration / count,
            };
        } catch {
            return { count: 0, errorRate: 0, avgDuration: 0 };
        }
    }
}
