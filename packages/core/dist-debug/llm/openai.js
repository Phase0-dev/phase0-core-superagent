const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4-turbo-preview";
const DEFAULT_TIMEOUT_MS = 60_000;
/**
 * OpenAI-compatible provider using standard fetch.
 * Supports OpenAI, Ollama, and other compatible endpoints.
 */
export class OpenAIProvider {
    id = "openai";
    apiKey;
    baseUrl;
    model;
    timeoutMs;
    constructor(config) {
        this.apiKey = config.apiKey || process.env.OPENAI_API_KEY || "";
        this.baseUrl = config.baseUrl || process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL;
        this.model = config.model || process.env.OPENAI_MODEL || DEFAULT_MODEL;
        this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
    }
    isReady() {
        // For local models (e.g. Ollama), apiKey might not be needed.
        // For OpenAI, it is required.
        if (this.baseUrl.includes("api.openai.com") && !this.apiKey)
            return false;
        return true;
    }
    async chat(messages, options) {
        const url = `${this.baseUrl}/chat/completions`.replace(/([^:]\/)\/+/g, "$1"); // remove double slashes
        const headers = {
            "Content-Type": "application/json",
        };
        if (this.apiKey) {
            headers["Authorization"] = `Bearer ${this.apiKey}`;
        }
        const body = {
            model: this.model,
            messages,
            response_format: options?.jsonMode ? { type: "json_object" } : undefined,
        };
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), this.timeoutMs);
            const response = await fetch(url, {
                method: "POST",
                headers,
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(id);
            if (!response.ok) {
                const text = await response.text();
                throw new Error(`OpenAI API error: ${response.status} ${response.statusText} - ${text}`);
            }
            const data = (await response.json());
            return data;
        }
        catch (error) {
            // Enhance error message for debugging
            if (error instanceof Error && error.name === 'AbortError') {
                throw new Error(`OpenAI request timed out after ${this.timeoutMs}ms`);
            }
            throw error;
        }
    }
}
//# sourceMappingURL=openai.js.map