const DEFAULT_OLLAMA_BASE = "http://127.0.0.1:11434/v1";
const DEFAULT_MODEL = "qwen2.5-coder:7b";
const DEFAULT_TIMEOUT = 120_000; // 2 min for large local models
export class OllamaProvider {
    id = "ollama";
    baseUrl;
    model;
    timeoutMs;
    constructor(config) {
        this.baseUrl = config.baseUrl || process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE;
        this.model = config.model || process.env.OLLAMA_MODEL || DEFAULT_MODEL;
        this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT;
    }
    isReady() {
        return true; // Ollama is local; no API key needed
    }
    /** Native base URL (without /v1). */
    get nativeBase() {
        return this.baseUrl.replace(/\/v1\/?$/, "");
    }
    /** Ping Ollama server to check availability. */
    async ping() {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), 3000);
            const res = await fetch(this.nativeBase, { signal: controller.signal });
            clearTimeout(id);
            return res.ok;
        }
        catch {
            return false;
        }
    }
    /** List locally available models. */
    async listModels() {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), 5000);
            const res = await fetch(`${this.nativeBase}/api/tags`, {
                signal: controller.signal,
            });
            clearTimeout(id);
            if (!res.ok)
                return [];
            const data = (await res.json());
            return (data.models ?? []).map((m) => m.name);
        }
        catch {
            return [];
        }
    }
    /** Pull a model (returns when complete). */
    async pullModel(modelName) {
        const res = await fetch(`${this.nativeBase}/api/pull`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: modelName, stream: false }),
        });
        if (!res.ok) {
            throw new Error(`Ollama pull failed for "${modelName}": ${res.status} ${res.statusText}`);
        }
        // Drain response body
        await res.text();
    }
    async chat(messages, options) {
        const url = `${this.baseUrl}/chat/completions`.replace(/([^:]\/)\/+/g, "$1");
        const body = {
            model: this.model,
            messages,
            response_format: options?.jsonMode ? { type: "json_object" } : undefined,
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
                const text = await response.text();
                throw new Error(`Ollama API error: ${response.status} ${response.statusText} - ${text}`);
            }
            return (await response.json());
        }
        catch (error) {
            clearTimeout(id);
            if (error instanceof Error && error.name === "AbortError") {
                throw new Error(`Ollama request timed out after ${this.timeoutMs}ms. ` +
                    `Model: ${this.model}. Ensure the model is downloaded and Ollama is running.`);
            }
            throw error;
        }
    }
}
//# sourceMappingURL=ollama.js.map