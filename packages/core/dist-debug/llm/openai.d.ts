import type { LLMProvider, ChatMessage, ChatCompletion, InitialLLMConfig } from "./provider.js";
/**
 * OpenAI-compatible provider using standard fetch.
 * Supports OpenAI, Ollama, and other compatible endpoints.
 */
export declare class OpenAIProvider implements LLMProvider {
    id: string;
    private apiKey;
    private baseUrl;
    private model;
    private timeoutMs;
    constructor(config: InitialLLMConfig);
    isReady(): boolean;
    chat(messages: ChatMessage[], options?: {
        jsonMode?: boolean;
    }): Promise<ChatCompletion>;
}
