
import { LLMProvider, ChatMessage, ChatCompletion } from "./provider.js";

export class OpenAIProvider implements LLMProvider {
    readonly id = "openai";
    private apiKey: string;
    private baseUrl: string;
    private model: string;
    private embeddingModel: string;
    private timeoutMs: number;

    isReady(): boolean {
        return !!this.apiKey;
    }

    constructor(config: {
        apiKey?: string;
        baseUrl?: string;
        model?: string;
        embeddingModel?: string;
        timeoutMs?: number;
    }) {
        this.apiKey = config.apiKey || "";
        this.baseUrl = config.baseUrl || "https://api.openai.com/v1";
        this.model = config.model || "gpt-4o";
        this.embeddingModel = config.embeddingModel || "text-embedding-3-small";
        this.timeoutMs = config.timeoutMs || 60000;
    }

    async chat(messages: ChatMessage[], options?: { jsonMode?: boolean }): Promise<ChatCompletion> {
        const url = `${this.baseUrl}/chat/completions`.replace(/([^:])\/\//g, "$1/");
        const body = {
            model: this.model,
            messages,
            response_format: options?.jsonMode ? { type: "json_object" } : undefined,
        };

        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const response = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${this.apiKey}`,
                },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(id);

            if (!response.ok) {
                const text = await response.text();
                throw new Error(`OpenAI API error: ${response.status} ${response.statusText} - ${text}`);
            }

            const data = await response.json();
            return data as ChatCompletion;
        } catch (error) {
            clearTimeout(id);
            if (error instanceof Error && error.name === "AbortError") {
                throw new Error(`OpenAI request timed out after ${this.timeoutMs}ms`);
            }
            throw error;
        }
    }

    async listModels(): Promise<string[]> {
        const url = `${this.baseUrl}/models`;
        const response = await fetch(url, {
            headers: {
                "Authorization": `Bearer ${this.apiKey}`,
            },
        });
        if (!response.ok) return [];
        const data = await response.json();
        return (data.data || []).map((m: any) => m.id);
    }

    async embed(text: string): Promise<number[]> {
        const url = `${this.baseUrl}/embeddings`.replace(/([^:])\/\//g, "$1/");
        const body = {
            model: this.embeddingModel,
            input: text,
        };

        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const response = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${this.apiKey}`,
                },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(id);

            if (!response.ok) {
                const text = await response.text();
                throw new Error(`OpenAI embedding error: ${response.status} ${response.statusText} - ${text}`);
            }

            const data = await response.json();
            return data.data[0].embedding;
        } catch (error) {
            clearTimeout(id);
            if (error instanceof Error && error.name === "AbortError") {
                throw new Error(`OpenAI embedding request timed out after ${this.timeoutMs}ms`);
            }
            throw error;
        }
    }
}
