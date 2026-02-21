import { LLMProvider, ChatMessage, ChatCompletion } from "./provider.js";
export declare class OpenAIProvider implements LLMProvider {
    readonly id = "openai";
    private apiKey;
    private baseUrl;
    private model;
    private timeoutMs;
    isReady(): boolean;
    constructor(config: {
        apiKey?: string;
        baseUrl?: string;
        model?: string;
        timeoutMs?: number;
    });
    chat(messages: ChatMessage[], options?: {
        jsonMode?: boolean;
    }): Promise<ChatCompletion>;
    listModels(): Promise<string[]>;
}
