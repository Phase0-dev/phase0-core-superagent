/**
 * Tool Result Memoization Cache.
 *
 * Section 7 — Performance & Caching:
 *   - Memoize deterministic tool results
 *   - Content-hash-based cache key
 *   - TTL-based expiration
 *   - Hit/miss tracking for observability
 *   - Token accounting per subsystem
 */

import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

// ─── Types ───────────────────────────────────────────────────────────────────

interface CachedResult {
    toolId: string;
    inputHash: string;
    output: unknown;
    ok: boolean;
    cachedAt: number;
    ttlMs: number;
    hitCount: number;
    tokenSize: number;
}

interface MemoStats {
    hits: number;
    misses: number;
    evictions: number;
    totalTokensSaved: number;
}

// ─── Deterministic Tool Whitelist ────────────────────────────────────────────
// Only these tools are safe to memoize (must be side-effect-free).
const DETERMINISTIC_TOOLS = new Set([
    "memory_search",
    "memory_get",
    "sessions_list",
]);

// ─── Cache Config ────────────────────────────────────────────────────────────

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_ENTRIES = 200;

// ─── Memoization Cache ──────────────────────────────────────────────────────

export class ToolMemoCache {
    private cache = new Map<string, CachedResult>();
    private stats: MemoStats = { hits: 0, misses: 0, evictions: 0, totalTokensSaved: 0 };
    private cacheDir: string;

    constructor(projectRoot: string) {
        this.cacheDir = path.join(projectRoot, ".phasezero", "cache");
    }

    /**
     * Check if a tool is eligible for memoization.
     */
    canMemoize(toolId: string): boolean {
        return DETERMINISTIC_TOOLS.has(toolId);
    }

    /**
     * Compute cache key from tool ID and input arguments.
     */
    private computeKey(toolId: string, input: Record<string, unknown>): string {
        const hash = createHash("sha256")
            .update(toolId + "|" + JSON.stringify(input, Object.keys(input).sort()))
            .digest("hex")
            .slice(0, 16);
        return `${toolId}:${hash}`;
    }

    /**
     * Look up a cached result. Returns undefined on miss.
     */
    get(toolId: string, input: Record<string, unknown>): { ok: boolean; output: unknown } | undefined {
        if (!this.canMemoize(toolId)) {
            this.stats.misses++;
            return undefined;
        }

        const key = this.computeKey(toolId, input);
        const entry = this.cache.get(key);

        if (!entry) {
            this.stats.misses++;
            return undefined;
        }

        // Check TTL
        if (Date.now() - entry.cachedAt > entry.ttlMs) {
            this.cache.delete(key);
            this.stats.misses++;
            this.stats.evictions++;
            return undefined;
        }

        // Cache hit
        entry.hitCount++;
        this.stats.hits++;
        this.stats.totalTokensSaved += entry.tokenSize;
        return { ok: entry.ok, output: entry.output };
    }

    /**
     * Store a result in the cache.
     */
    set(
        toolId: string,
        input: Record<string, unknown>,
        result: { ok: boolean; output: unknown },
        ttlMs = DEFAULT_TTL_MS,
    ): void {
        if (!this.canMemoize(toolId)) return;

        // Evict oldest if at capacity
        if (this.cache.size >= MAX_CACHE_ENTRIES) {
            const oldest = [...this.cache.entries()].sort(
                (a, b) => a[1].cachedAt - b[1].cachedAt,
            )[0];
            if (oldest) {
                this.cache.delete(oldest[0]);
                this.stats.evictions++;
            }
        }

        const key = this.computeKey(toolId, input);
        const outputStr = typeof result.output === "string"
            ? result.output
            : JSON.stringify(result.output ?? "");

        this.cache.set(key, {
            toolId,
            inputHash: key.split(":")[1],
            output: result.output,
            ok: result.ok,
            cachedAt: Date.now(),
            ttlMs,
            hitCount: 0,
            tokenSize: Math.ceil(outputStr.length / 4), // Rough chars-to-tokens
        });
    }

    /**
     * Get hit/miss stats for observability.
     */
    getStats(): MemoStats & { cacheSize: number } {
        return { ...this.stats, cacheSize: this.cache.size };
    }

    /**
     * Clear the entire cache.
     */
    clear(): void {
        this.cache.clear();
    }

    /**
     * Persist cache stats to disk for cross-session observability.
     */
    async persistStats(): Promise<void> {
        try {
            await fs.mkdir(this.cacheDir, { recursive: true });
            const statsPath = path.join(this.cacheDir, "memo-stats.json");
            await fs.writeFile(statsPath, JSON.stringify(this.getStats(), null, 2), "utf-8");
        } catch {
            // Non-fatal
        }
    }
}
