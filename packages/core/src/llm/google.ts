/**
 * Google Gemini provider - OpenAI-compatible endpoint with proper authentication.
 * 
 * Google's OpenAI-compatible endpoint supports Bearer token authentication.
 * Model IDs should be simple format: gemini-2.5-flash, gemini-1.5-pro, etc.
 */
import type { LLMProvider, ChatMessage, ChatCompletion, InitialLLMConfig } from "./provider.js";

const DEFAULT_GOOGLE_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
const DEFAULT_MODEL = "gemini-2.5-flash";
const DEFAULT_TIMEOUT = 60_000;

export class GoogleProvider implements LLMProvider {
    readonly id = "google";
    private apiKey: string;
    private baseUrl: string;
    private model: string;
    private timeoutMs: number;

    constructor(config: InitialLLMConfig) {
        this.apiKey = config.apiKey || "";
        this.baseUrl = config.baseUrl || DEFAULT_GOOGLE_BASE;
        this.model = config.model || DEFAULT_MODEL;
        this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT;
    }

    isReady(): boolean {
        return !!this.apiKey;
    }

    async chat(messages: ChatMessage[], options?: { jsonMode?: boolean }): Promise<ChatCompletion> {
        if (!this.apiKey) {
            throw new Error("Google API key is required");
        }

        // Ensure base URL ends with / but doesn't have double slashes
        const cleanBaseUrl = this.baseUrl.replace(/\/+$/, "");
        const url = `${cleanBaseUrl}/chat/completions`;

        const body: any = {
            model: this.model,
            messages,
        };

        if (options?.jsonMode) {
            body.response_format = { type: "json_object" };
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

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

            clearTimeout(timeoutId);

            if (!response.ok) {
                const text = await response.text();
                let errorMessage = `Google API error: ${response.status} ${response.statusText}`;

                try {
                    const errorData = JSON.parse(text);
                    if (errorData.error?.message) {
                        errorMessage += ` - ${errorData.error.message}`;
                    } else {
                        errorMessage += ` - ${text}`;
                    }
                } catch {
                    errorMessage += ` - ${text}`;
                }

                throw new Error(errorMessage);
            }

            const data = await response.json();
            return data as ChatCompletion;
        } catch (error) {
            clearTimeout(timeoutId);
            if (error instanceof Error && error.name === "AbortError") {
                throw new Error(`Google request timed out after ${this.timeoutMs}ms. Model: ${this.model}. This can happen with large models or slow connections. Try increasing the timeout.`);
            }
            throw error;
        }
    }

    async embed(_text: string): Promise<number[]> {
        throw new Error("Embedding not yet supported by Google provider. Use OpenAI or Ollama for embeddings.");
    }
}
