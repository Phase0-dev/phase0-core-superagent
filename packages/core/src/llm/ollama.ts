/**
 * Ollama-specific LLM provider.
 *
 * Uses the OpenAI-compatible endpoint at /v1/chat/completions
 * but adds Ollama-specific health checks and model discovery.
 *
 * Error handling covers:
 *   - Ollama not running (ECONNREFUSED)
 *   - Model not found / not pulled (404)
 *   - Model still loading (503 / slow first request)
 *   - Request timeout (AbortError)
 */
import type { LLMProvider, ChatMessage, ChatCompletion, InitialLLMConfig } from "./provider.js";

const DEFAULT_OLLAMA_BASE = "http://127.0.0.1:11434/v1";
const DEFAULT_MODEL = "qwen2.5-coder:7b";
const DEFAULT_EMBEDDING_MODEL = "nomic-embed-text";
const DEFAULT_TIMEOUT = 600_000; // 10 min for large local models

/**
 * Walk an Error's `cause` chain to find a nested error with the given `code`.
 * Node.js `fetch()` wraps network errors inside TypeError → cause → cause chains.
 */
function hasNestedCode(err: unknown, code: string): boolean {
    let cur: unknown = err;
    for (let depth = 0; depth < 10 && cur; depth++) {
        if (cur && typeof cur === "object") {
            if ((cur as any).code === code) return true;
            cur = (cur as any).cause;
        } else {
            break;
        }
    }
    return false;
}

/** Detect if an error is a connection-refused error (works with Node.js native fetch). */
function isConnectionRefused(err: unknown): boolean {
    return hasNestedCode(err, "ECONNREFUSED") || hasNestedCode(err, "ECONNRESET");
}

/** Detect if an error is an abort / timeout error. */
function isAbortError(err: unknown): boolean {
    if (err instanceof Error) {
        if (err.name === "AbortError") return true;
        if (err.message?.includes("abort")) return true;
    }
    return false;
}

export class OllamaProvider implements LLMProvider {
    public id = "ollama";
    private baseUrl: string;
    private model: string;
    private embeddingModel: string;
    private timeoutMs: number;

    constructor(config: InitialLLMConfig) {
        // Normalize: always store the base WITHOUT trailing slash
        const raw = config.baseUrl || process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE;
        this.baseUrl = raw.replace(/\/+$/, "");
        this.model = config.model || process.env.OLLAMA_MODEL || DEFAULT_MODEL;
        this.embeddingModel = config.embeddingModel || process.env.OLLAMA_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL;
        this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT;
    }

    isReady(): boolean {
        return true; // Ollama is local; no API key needed
    }

    /** Native base URL (without /v1). */
    private get nativeBase(): string {
        return this.baseUrl.replace(/\/v1\/?$/, "");
    }

    /** Ensure the base URL ends with /v1 for OpenAI-compatible endpoints. */
    private get openaiBase(): string {
        if (/\/v1\/?$/.test(this.baseUrl)) return this.baseUrl.replace(/\/+$/, "");
        return `${this.baseUrl}/v1`;
    }

    /** Ping Ollama server to check availability. */
    async ping(): Promise<boolean> {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), 5000);
            const res = await fetch(this.nativeBase, { signal: controller.signal });
            clearTimeout(id);
            // Ollama returns 200 with "Ollama is running" text
            return res.status === 200;
        } catch {
            return false;
        }
    }

    /**
     * Full health check: returns detailed diagnostics.
     * Useful for setup wizard and doctor commands.
     */
    async healthCheck(): Promise<{
        serverReachable: boolean;
        modelsAvailable: string[];
        requestedModelAvailable: boolean;
        error?: string;
    }> {
        const result = {
            serverReachable: false,
            modelsAvailable: [] as string[],
            requestedModelAvailable: false,
            error: undefined as string | undefined,
        };

        // 1. Check server
        try {
            result.serverReachable = await this.ping();
        } catch {
            result.error = `Cannot reach Ollama at ${this.nativeBase}. Is Ollama running? (try: ollama serve)`;
            return result;
        }

        if (!result.serverReachable) {
            result.error = `Ollama is not responding at ${this.nativeBase}. Start it with: ollama serve`;
            return result;
        }

        // 2. List models
        try {
            result.modelsAvailable = await this.listModels();
        } catch {
            result.error = "Ollama is running but model listing failed.";
            return result;
        }

        // 3. Check if the configured model is available
        const normalizedModel = this.model.toLowerCase();
        result.requestedModelAvailable = result.modelsAvailable.some(
            (m) => m.toLowerCase() === normalizedModel || m.toLowerCase().startsWith(normalizedModel.split(":")[0]),
        );

        if (!result.requestedModelAvailable && result.modelsAvailable.length > 0) {
            result.error =
                `Model "${this.model}" not found locally. Available: ${result.modelsAvailable.join(", ")}. ` +
                `Pull it with: ollama pull ${this.model}`;
        } else if (!result.requestedModelAvailable) {
            result.error = `No models found in Ollama. Pull your model with: ollama pull ${this.model}`;
        }

        return result;
    }

    /** List locally available models. */
    async listModels(): Promise<string[]> {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), 5000);
            const res = await fetch(`${this.nativeBase}/api/tags`, {
                signal: controller.signal,
            });
            clearTimeout(id);

            if (!res.ok) return [];

            const data = (await res.json()) as {
                models: Array<{ name: string }>;
            };
            return (data.models ?? []).map((m) => m.name);
        } catch {
            return [];
        }
    }

    /** Pull a model (returns when complete). */
    async pullModel(modelName: string): Promise<void> {
        const controller = new AbortController();
        // Pulling can take a VERY long time — 30 min timeout
        const id = setTimeout(() => controller.abort(), 30 * 60 * 1000);
        try {
            const res = await fetch(`${this.nativeBase}/api/pull`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: modelName, stream: false }),
                signal: controller.signal,
            });
            clearTimeout(id);
            if (!res.ok) {
                throw new Error(
                    `Ollama pull failed for "${modelName}": ${res.status} ${res.statusText}`,
                );
            }
            // Drain response body
            await res.text();
        } catch (err) {
            clearTimeout(id);
            if (isConnectionRefused(err)) {
                throw new Error(
                    `Cannot connect to Ollama at ${this.nativeBase}. Is Ollama running? Start it with: ollama serve`,
                );
            }
            throw err;
        }
    }

    async chat(
        messages: ChatMessage[],
        options?: { jsonMode?: boolean },
    ): Promise<ChatCompletion> {
        const url = `${this.openaiBase}/chat/completions`;
        const body = {
            model: this.model,
            messages,
            response_format: options?.jsonMode
                ? { type: "json_object" }
                : undefined,
            stream: false,
        };

        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(id);

            if (!response.ok) {
                const text = await response.text().catch(() => "");

                if (response.status === 404) {
                    throw new Error(
                        `Ollama model "${this.model}" not found. ` +
                        `Pull it with: ollama pull ${this.model}`,
                    );
                }

                if (response.status === 503 || response.status === 500) {
                    // Ollama may return 500/503 when the model is still loading
                    throw new Error(
                        `Ollama returned ${response.status}. The model "${this.model}" may still be loading. ` +
                        `Wait a moment and try again. Details: ${text.slice(0, 300)}`,
                    );
                }

                throw new Error(
                    `Ollama API error: ${response.status} ${response.statusText} — ${text.slice(0, 500)}`,
                );
            }

            const data = (await response.json()) as ChatCompletion;

            // Validate response structure
            if (!data.choices || !Array.isArray(data.choices) || data.choices.length === 0) {
                throw new Error(
                    `Ollama returned an empty response for model "${this.model}". ` +
                    `The model may not support the chat completions format. ` +
                    `Try a different model or check Ollama logs.`,
                );
            }

            return data;
        } catch (error) {
            clearTimeout(id);

            // Connection refused — Ollama not running
            if (isConnectionRefused(error)) {
                throw new Error(
                    `Cannot connect to Ollama at ${this.baseUrl}. ` +
                    `Is Ollama running? Start it with: ollama serve`,
                );
            }

            // Timeout
            if (isAbortError(error)) {
                throw new Error(
                    `Ollama request timed out after ${this.timeoutMs}ms. ` +
                    `Model: ${this.model}. ` +
                    `This can happen with large models on limited hardware. ` +
                    `Try increasing the timeout or using a smaller model.`,
                );
            }

            throw error;
        }
    }

    /**
     * Generate embeddings using Ollama's native /api/embeddings endpoint.
     */
    async embed(text: string): Promise<number[]> {
        const url = `${this.nativeBase}/api/embeddings`;
        const body = {
            model: this.embeddingModel,
            prompt: text,
        };

        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(id);

            if (!res.ok) {
                if (res.status === 404) {
                    throw new Error(
                        `Embedding model "${this.embeddingModel}" not found. Pull it with: ollama pull ${this.embeddingModel}`
                    );
                }
                throw new Error(`Ollama embedding failed: ${res.status} ${res.statusText}`);
            }

            const data = (await res.json()) as { embedding: number[] };
            return data.embedding;
        } catch (err) {
            clearTimeout(id);
            if (isConnectionRefused(err)) {
                throw new Error(
                    `Cannot connect to Ollama at ${this.nativeBase}. Is Ollama running?`
                );
            }
            throw err;
        }
    }
}
