/**
 * Persistent Local Vector Store — QMD-equivalent vector memory.
 *
 * Enhancements over OpenClaw:
 *   - Index segmentation: session / long-term / tool-result / sub-agent scopes
 *   - Hybrid retrieval: vector similarity + anchor/entity boost + recency decay
 *   - Deduplication before injection
 *   - Token-budget-aware chunk selection
 *   - Hard cap on memory injection percentage
 */

import fs from "node:fs/promises";
import path from "node:path";

// ─── Types ───────────────────────────────────────────────────────────────────

export type MemoryScope = "session" | "long-term" | "tool-result" | "sub-agent";

export interface VectorEntry {
    id: string;
    vector: number[];
    content: string;
    metadata: Record<string, any>;
    /** Memory segment scope. */
    scope?: MemoryScope;
    /** Anchor/entity for entity-boost retrieval. */
    anchor?: string;
    /** Timestamp for recency decay. */
    createdAt?: number;
}

export interface VectorSearchOptions {
    /** Max results to return. */
    limit?: number;
    /** Minimum cosine similarity threshold. */
    minScore?: number;
    /** Filter by scope. */
    scope?: MemoryScope;
    /** Filter by anchor/entity match. */
    anchorFilter?: string;
    /** Recency decay factor (0 = no decay, 1 = strong decay). */
    recencyDecay?: number;
    /** Anchor boost multiplier (default 1.2). */
    anchorBoost?: number;
    /** Max chars total across all results (token-budget-aware). */
    maxTotalChars?: number;
    /** Deduplicate results by content similarity. */
    deduplicate?: boolean;
}

export interface VectorStore {
    add(entries: VectorEntry[]): Promise<void>;
    search(queryVector: number[], options?: VectorSearchOptions): Promise<Array<VectorEntry & { score: number }>>;
    load?(): Promise<void>;
    save?(): Promise<void>;
    delete?(id: string): Promise<boolean>;
    count?(): number;
}

// ─── Cosine Similarity ───────────────────────────────────────────────────────

function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
}

// ─── Content Deduplication ───────────────────────────────────────────────────

function jaroWinklerSimilarity(s1: string, s2: string): number {
    if (s1 === s2) return 1;
    const maxLen = Math.max(s1.length, s2.length);
    if (maxLen === 0) return 1;
    // Simple overlap ratio for performance
    const set1 = new Set(s1.toLowerCase().split(/\s+/));
    const set2 = new Set(s2.toLowerCase().split(/\s+/));
    let overlap = 0;
    for (const w of set1) if (set2.has(w)) overlap++;
    return (2 * overlap) / (set1.size + set2.size);
}

function deduplicateResults<T extends { content: string; score: number }>(
    results: T[],
    threshold = 0.85,
): T[] {
    const kept: T[] = [];
    for (const r of results) {
        let isDup = false;
        for (const k of kept) {
            if (jaroWinklerSimilarity(r.content, k.content) > threshold) {
                isDup = true;
                break;
            }
        }
        if (!isDup) kept.push(r);
    }
    return kept;
}

// ─── Local Vector Store ──────────────────────────────────────────────────────

export class LocalVectorStore implements VectorStore {
    private filePath: string;
    private entries: VectorEntry[] = [];
    private loaded = false;

    constructor(filePath: string) {
        this.filePath = filePath;
    }

    async load(): Promise<void> {
        try {
            const raw = await fs.readFile(this.filePath, "utf-8");
            this.entries = JSON.parse(raw);
        } catch {
            this.entries = [];
        }
        this.loaded = true;
    }

    async save(): Promise<void> {
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        const tmp = `${this.filePath}.tmp-${Date.now()}`;
        await fs.writeFile(tmp, JSON.stringify(this.entries, null, 2), "utf-8");
        await fs.rename(tmp, this.filePath).catch(async () => {
            // Fallback: direct write if rename fails (cross-device)
            await fs.writeFile(this.filePath, JSON.stringify(this.entries, null, 2), "utf-8");
            await fs.unlink(tmp).catch(() => { });
        });
    }

    count(): number {
        return this.entries.length;
    }

    async add(newEntries: VectorEntry[]): Promise<void> {
        if (!this.loaded) await this.load();
        // Add createdAt if missing
        for (const e of newEntries) {
            if (!e.createdAt) e.createdAt = Date.now();
        }
        this.entries.push(...newEntries);
        await this.save();
    }

    async search(
        queryVector: number[],
        options: VectorSearchOptions = {},
    ): Promise<Array<VectorEntry & { score: number }>> {
        if (!this.loaded) await this.load();

        const {
            limit = 10,
            minScore = 0.3,
            scope,
            anchorFilter,
            recencyDecay = 0.1,
            anchorBoost = 1.2,
            maxTotalChars,
            deduplicate: dedup = true,
        } = options;

        const now = Date.now();
        const oneDay = 86_400_000;

        let candidates = this.entries;

        // Scope filter
        if (scope) {
            candidates = candidates.filter((e) => e.scope === scope);
        }

        // Anchor filter
        if (anchorFilter) {
            const lowerAnchor = anchorFilter.toLowerCase();
            candidates = candidates.filter(
                (e) => !e.anchor || e.anchor.toLowerCase().includes(lowerAnchor),
            );
        }

        // Score with similarity + recency + anchor boost
        const scored = candidates.map((entry) => {
            let score = cosineSimilarity(queryVector, entry.vector);

            // Recency decay: newer entries get a boost
            if (recencyDecay > 0 && entry.createdAt) {
                const ageInDays = (now - entry.createdAt) / oneDay;
                const recencyFactor = Math.exp(-recencyDecay * ageInDays * 0.1);
                score = score * (0.7 + 0.3 * recencyFactor);
            }

            // Anchor boost: if entry has an anchor that matches query text
            if (anchorFilter && entry.anchor) {
                const anchorLower = entry.anchor.toLowerCase();
                if (anchorLower.includes(anchorFilter.toLowerCase())) {
                    score *= anchorBoost;
                }
            }

            return { ...entry, score };
        });

        // Filter by minScore and sort
        let results = scored
            .filter((r) => r.score >= minScore)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit * 2); // Over-fetch for dedup

        // Deduplication
        if (dedup) {
            results = deduplicateResults(results);
        }

        // Token-budget-aware truncation
        if (maxTotalChars && maxTotalChars > 0) {
            const budgeted: typeof results = [];
            let totalChars = 0;
            for (const r of results) {
                if (totalChars + r.content.length > maxTotalChars) break;
                budgeted.push(r);
                totalChars += r.content.length;
            }
            results = budgeted;
        }

        return results.slice(0, limit);
    }

    async delete(id: string): Promise<boolean> {
        if (!this.loaded) await this.load();
        const initialLen = this.entries.length;
        this.entries = this.entries.filter((e) => e.id !== id);
        if (this.entries.length !== initialLen) {
            await this.save();
            return true;
        }
        return false;
    }

    /** Get all entries for a given scope. */
    async getByScope(scope: MemoryScope): Promise<VectorEntry[]> {
        if (!this.loaded) await this.load();
        return this.entries.filter((e) => e.scope === scope);
    }

    /** Prune old entries beyond a count limit per scope. */
    async pruneScope(scope: MemoryScope, maxEntries: number): Promise<number> {
        if (!this.loaded) await this.load();
        const scopeEntries = this.entries
            .filter((e) => e.scope === scope)
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        if (scopeEntries.length <= maxEntries) return 0;

        const toRemove = new Set(scopeEntries.slice(maxEntries).map((e) => e.id));
        const initialLen = this.entries.length;
        this.entries = this.entries.filter((e) => !toRemove.has(e.id));
        const removed = initialLen - this.entries.length;

        if (removed > 0) await this.save();
        return removed;
    }
}
