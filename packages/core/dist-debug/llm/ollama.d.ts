/**
 * Ollama-specific LLM provider.
 *
 * Uses the OpenAI-compatible endpoint at /v1/chat/completions
 * but adds Ollama-specific health checks and model discovery.
 */
import type { LLMProvider, ChatMessage, ChatCompletion, InitialLLMConfig } from "./provider.js";
export declare class OllamaProvider implements LLMProvider {
    id: string;
    private baseUrl;
    private model;
    private timeoutMs;
    constructor(config: InitialLLMConfig);
    isReady(): boolean;
    /** Native base URL (without /v1). */
    private get nativeBase();
    /** Ping Ollama server to check availability. */
    ping(): Promise<boolean>;
    /** List locally available models. */
    listModels(): Promise<string[]>;
    /** Pull a model (returns when complete). */
    pullModel(modelName: string): Promise<void>;
    chat(messages: ChatMessage[], options?: {
        jsonMode?: boolean;
    }): Promise<ChatCompletion>;
}
