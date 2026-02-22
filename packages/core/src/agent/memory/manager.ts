/**
 * Advanced Memory Manager — orchestrates multi-scope memory.
 *
 * ARCHITECTURAL FIX: VectorStore and EmbeddingCache are now optional.
 * When no LLM embedding provider is available, the system gracefully
 * degrades to keyword-based search over JSON files. This removes the
 * hard dependency on vector infrastructure that Crush doesn't use.
 *
 * Features:
 *   - 4 scope segments: session / long-term / tool-result / sub-agent
 *   - Hybrid retrieval: vector (optional) + keyword + recency
 *   - Token-budget-aware injection with configurable hard caps
 *   - Persistent embedding cache (when vector store enabled)
 *   - Memory write auditing to persistent registry
 */

import path from "node:path";
import fs from "node:fs/promises";
import {
    LocalVectorStore,
    type VectorStore,
    type VectorEntry,
    type VectorSearchOptions,
    type MemoryScope,
} from "./vector-store.js";
import { EmbeddingCache } from "./embedding-cache.js";
import type { LLMProvider } from "../../llm/provider.js";
import {
    writeLongTerm,
    writeShortTerm,
    readLongTerm,
    readShortTerm,
    type MemoryEntry,
    ensureMemoryDir,
    formatLongTermForContext,
    formatShortTermForContext,
    deleteLongTerm,
} from "../memory/storage.js";

// ─── Constants ───────────────────────────────────────────────────────────────

/** Max memory injection as percentage of context window. */
const DEFAULT_MAX_MEMORY_INJECTION_PCT = 30;
/** Max entries per scope before pruning. */
const MAX_SESSION_ENTRIES = 100;
const MAX_TOOL_RESULT_ENTRIES = 200;
const MAX_SUBAGENT_ENTRIES = 50;
/** Memory write log file. */
const MEMORY_WRITES_LOG = "memory-writes.jsonl";

// ─── Memory Write Registry ──────────────────────────────────────────────────

interface MemoryWriteEntry {
    timestamp: string;
    id: string;
    scope: MemoryScope;
    contentPreview: string;
    tags: string[];
    tokenSize: number;
    durationMs: number;
}

async function logMemoryWrite(
    projectRoot: string,
    entry: MemoryWriteEntry,
): Promise<void> {
    try {
        const dir = path.join(projectRoot, ".phasezero", "logs");
        await fs.mkdir(dir, { recursive: true });
        const p = path.join(dir, MEMORY_WRITES_LOG);
        await fs.appendFile(p, JSON.stringify(entry) + "\n", "utf-8");
    } catch {
        // Non-fatal
    }
}

export async function readMemoryWriteLog(
    projectRoot: string,
    maxEntries = 50,
): Promise<MemoryWriteEntry[]> {
    try {
        const p = path.join(projectRoot, ".phasezero", "logs", MEMORY_WRITES_LOG);
        const raw = await fs.readFile(p, "utf-8");
        const lines = raw.split("\n").filter(Boolean);
        return lines
            .slice(-maxEntries)
            .map((l) => {
                try { return JSON.parse(l) as MemoryWriteEntry; } catch { return null; }
            })
            .filter(Boolean) as MemoryWriteEntry[];
    } catch {
        return [];
    }
}

// ─── Memory Manager ──────────────────────────────────────────────────────────

export class MemoryManager {
    private vectorStore: VectorStore | null;
    private embeddingCache: EmbeddingCache | null;
    private projectRoot: string;
    private llmProvider?: LLMProvider;
    private isInitialized = false;
    private maxInjectionPct: number;

    constructor(
        projectRoot: string,
        llmProvider?: LLMProvider,
        maxInjectionPct = DEFAULT_MAX_MEMORY_INJECTION_PCT,
    ) {
        this.projectRoot = projectRoot;
        this.llmProvider = llmProvider;
        this.maxInjectionPct = maxInjectionPct;
        const memoryDir = path.join(projectRoot, ".phasezero", "memory");

        // Vector store + embedding cache are optional — only created when
        // an LLM provider with embedding support is available.
        if (llmProvider) {
            this.vectorStore = new LocalVectorStore(path.join(memoryDir, "vectors.json"));
            this.embeddingCache = new EmbeddingCache(path.join(memoryDir, "cache"));
        } else {
            this.vectorStore = null;
            this.embeddingCache = null;
        }
    }

    async initialize(): Promise<void> {
        if (this.isInitialized) return;
        await ensureMemoryDir(this.projectRoot);
        if (this.vectorStore instanceof LocalVectorStore) {
            await this.vectorStore.load();
        }
        if (this.embeddingCache) {
            await this.embeddingCache.load();
        }
        this.isInitialized = true;
    }

    // ── Embedding ────────────────────────────────────────────────────────

    private async embed(text: string, model?: string): Promise<number[] | null> {
        if (!this.llmProvider || !this.embeddingCache) return null;
        const modelName = model || "default";

        // Deterministic re-embedding guard: check cache first
        const cached = await this.embeddingCache.get(text, modelName);
        if (cached) return cached;

        try {
            const vector = await this.llmProvider.embed(text);
            if (vector && vector.length > 0) {
                await this.embeddingCache.set(text, modelName, vector);
                return vector;
            }
        } catch (err) {
            console.warn("[MemoryManager] Embedding failed:", err instanceof Error ? err.message : err);
        }
        return null;
    }

    // ── Store ────────────────────────────────────────────────────────────

    async store(
        content: string,
        tags: string[] = [],
        type: MemoryEntry["type"] = "fact",
        anchor?: string,
        scope: MemoryScope = "long-term",
    ): Promise<string> {
        const start = Date.now();
        await this.initialize();

        const id = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        // 1. Write to structured JSON (source of truth)
        await writeLongTerm(this.projectRoot, { id, content, type, tags, anchor });

        // 2. Vectorize and index with scope (only if vector store available)
        if (this.vectorStore) {
            const vector = await this.embed(content);
            if (vector) {
                const entry: VectorEntry = {
                    id,
                    vector,
                    content,
                    scope,
                    anchor,
                    createdAt: Date.now(),
                    metadata: { type, tags, anchor, scope },
                };
                await this.vectorStore.add([entry]);
            }
        }

        // 3. Audit log
        await logMemoryWrite(this.projectRoot, {
            timestamp: new Date().toISOString(),
            id,
            scope,
            contentPreview: content.slice(0, 200),
            tags,
            tokenSize: Math.ceil(content.length / 4),
            durationMs: Date.now() - start,
        });

        // 4. Auto-prune if scope exceeds limits
        await this.autoPrune(scope);

        return id;
    }

    /** Store a tool result memory (auto-scoped). */
    async storeToolResult(
        toolId: string,
        input: string,
        output: string,
        durationMs: number,
    ): Promise<string> {
        const content = `Tool: ${toolId}\nInput: ${input.slice(0, 200)}\nOutput: ${output.slice(0, 500)}`;
        return this.store(content, [toolId, "tool-result"], "fact", toolId, "tool-result");
    }

    /** Store a sub-agent result memory (auto-scoped). */
    async storeSubAgentResult(
        agentId: string,
        task: string,
        output: string,
    ): Promise<string> {
        const content = `SubAgent ${agentId}: ${task.slice(0, 200)}\nResult: ${output.slice(0, 500)}`;
        return this.store(content, [agentId, "sub-agent"], "fact", agentId, "sub-agent");
    }

    // ── Search ───────────────────────────────────────────────────────────

    async search(
        query: string,
        limit = 5,
        minScore = 0.4,
        scope?: MemoryScope,
        anchorFilter?: string,
    ): Promise<Array<MemoryEntry & { score: number; scope?: MemoryScope }>> {
        await this.initialize();
        const vector = this.vectorStore ? await this.embed(query) : null;

        if (!vector || !this.vectorStore) {
            // Keyword-based fallback (always works, no vector store needed)
            const all = await readLongTerm(this.projectRoot);
            const lowerQ = query.toLowerCase();
            return all.entries
                .filter((e) => e.content.toLowerCase().includes(lowerQ))
                .slice(0, limit)
                .map((e) => ({ ...e, score: 1.0 }));
        }

        const searchOpts: VectorSearchOptions = {
            limit,
            minScore,
            scope,
            anchorFilter,
            recencyDecay: 0.1,
            anchorBoost: 1.2,
            deduplicate: true,
        };

        const results = await this.vectorStore.search(vector, searchOpts);

        return results.map((r) => ({
            id: r.id,
            content: r.content,
            type: r.metadata?.type || "fact",
            tags: r.metadata?.tags || [],
            createdAt: r.metadata?.createdAt || new Date().toISOString(),
            anchor: r.metadata?.anchor,
            score: r.score,
            scope: r.scope,
        }));
    }

    // ── Context Retrieval (Budget-Aware) ─────────────────────────────────

    async retrieveContext(
        query: string,
        contextWindowTokens: number,
    ): Promise<string> {
        await this.initialize();

        // Hard cap: max injection percentage
        const maxChars = Math.floor(
            contextWindowTokens * 4 * (this.maxInjectionPct / 100),
        );

        // 1. Short-term (recency) — 30% of budget
        const shortBudget = Math.floor(maxChars * 0.3);
        const shortTerm = await readShortTerm(this.projectRoot);
        const shortContext = formatShortTermForContext(shortTerm.entries, shortBudget);

        // 2. Long-term semantic — 50% of budget
        const longBudget = Math.floor(maxChars * 0.5);
        let longContext = "";
        if (query.trim()) {
            const results = await this.search(query, 8, 0.5);
            if (results.length > 0) {
                const chunks: string[] = [];
                let totalChars = 0;
                for (const r of results) {
                    const line = `[${r.scope || "long-term"}|${r.type}] ${r.content} (score:${r.score.toFixed(2)})`;
                    if (totalChars + line.length > longBudget) break;
                    chunks.push(line);
                    totalChars += line.length;
                }
                longContext = chunks.join("\n");
            }
        } else {
            const long = await readLongTerm(this.projectRoot);
            longContext = formatLongTermForContext(long.entries.slice(-5), Math.floor(longBudget * 0.5));
        }

        // 3. Sub-agent memories — 20% of budget
        const subBudget = Math.floor(maxChars * 0.2);
        let subContext = "";
        if (query.trim()) {
            const subResults = await this.search(query, 3, 0.5, "sub-agent");
            if (subResults.length > 0) {
                const chunks: string[] = [];
                let totalChars = 0;
                for (const r of subResults) {
                    const line = `[sub-agent] ${r.content.slice(0, subBudget)}`;
                    if (totalChars + line.length > subBudget) break;
                    chunks.push(line);
                    totalChars += line.length;
                }
                subContext = chunks.join("\n");
            }
        }

        // Assemble with clear section markers
        const sections: string[] = [];
        if (shortContext.trim()) sections.push(`## Recent History\n${shortContext}`);
        if (longContext.trim()) sections.push(`## Relevant Memories\n${longContext}`);
        if (subContext.trim()) sections.push(`## Sub-Agent Insights\n${subContext}`);

        const combined = sections.join("\n\n");

        // Final safety check: never exceed hard cap
        if (combined.length > maxChars) {
            return combined.slice(0, maxChars) + "\n[... memory injection truncated to cap ...]";
        }
        return combined;
    }

    // ── Delete ───────────────────────────────────────────────────────────

    async delete(id: string): Promise<boolean> {
        await this.initialize();
        const vectorDeleted = this.vectorStore ? await this.vectorStore.delete?.(id) : false;
        const jsonDeleted = await deleteLongTerm(this.projectRoot, id);
        return !!(vectorDeleted || jsonDeleted);
    }

    // ── Auto-Prune ──────────────────────────────────────────────────────

    private async autoPrune(scope: MemoryScope): Promise<void> {
        if (!(this.vectorStore instanceof LocalVectorStore)) return;

        const limits: Record<MemoryScope, number> = {
            "session": MAX_SESSION_ENTRIES,
            "long-term": 500,
            "tool-result": MAX_TOOL_RESULT_ENTRIES,
            "sub-agent": MAX_SUBAGENT_ENTRIES,
        };

        const maxEntries = limits[scope];
        if (maxEntries) {
            const pruned = await this.vectorStore.pruneScope(scope, maxEntries);
            if (pruned > 0) {
                console.log(`[MemoryManager] Pruned ${pruned} entries from ${scope} scope.`);
            }
        }
    }

    // ── Stats ────────────────────────────────────────────────────────────

    async getStats(): Promise<{
        vectorCount: number;
        scopeCounts: Record<string, number>;
    }> {
        await this.initialize();
        const total = this.vectorStore?.count?.() ?? 0;
        const scopes: Record<string, number> = {};

        if (this.vectorStore instanceof LocalVectorStore) {
            for (const scope of ["session", "long-term", "tool-result", "sub-agent"] as MemoryScope[]) {
                const entries = await this.vectorStore.getByScope(scope);
                scopes[scope] = entries.length;
            }
        }

        return { vectorCount: total, scopeCounts: scopes };
    }
}
