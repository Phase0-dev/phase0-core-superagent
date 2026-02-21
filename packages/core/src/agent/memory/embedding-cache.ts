import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

interface CacheEntry {
    hash: string;
    model: string;
    vector: number[];
    createdAt: number;
}

export class EmbeddingCache {
    private cacheMap = new Map<string, CacheEntry>();
    private filePath: string;
    private initialized = false;

    constructor(dir: string) {
        this.filePath = path.join(dir, "embedding-cache.json");
    }

    async load(): Promise<void> {
        try {
            const raw = await fs.readFile(this.filePath, "utf-8");
            const data = JSON.parse(raw) as CacheEntry[];
            this.cacheMap = new Map(data.map(e => [this.keyFor(e.hash, e.model), e]));
        } catch {
            // cache miss/empty
        }
        this.initialized = true;
    }

    async save(): Promise<void> {
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        const data = Array.from(this.cacheMap.values());
        await fs.writeFile(this.filePath, JSON.stringify(data), "utf-8");
    }

    private keyFor(hash: string, model: string): string {
        return `${model}:${hash}`;
    }

    async get(text: string, model: string): Promise<number[] | null> {
        if (!this.initialized) await this.load();
        const hash = createHash("sha256").update(text).digest("hex");
        const entry = this.cacheMap.get(this.keyFor(hash, model));
        return entry ? entry.vector : null;
    }

    async set(text: string, model: string, vector: number[]): Promise<void> {
        if (!this.initialized) await this.load();
        const hash = createHash("sha256").update(text).digest("hex");
        const entry: CacheEntry = {
            hash,
            model,
            vector,
            createdAt: Date.now()
        };
        this.cacheMap.set(this.keyFor(hash, model), entry);
        await this.save();
    }
}
