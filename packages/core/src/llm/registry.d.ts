/**
 * LLM Provider Registry: Pluggable, multi-provider LLM backend management.
 *
 * Supports built-in presets (openai, anthropic, ollama, vllm, qwen),
 * auto-discovery of local models, and user-defined custom providers.
 */
import type { LLMProvider, InitialLLMConfig } from "./provider.js";
export interface ModelDefinition {
    id: string;
    name: string;
    contextWindow: number;
    maxTokens: number;
    reasoning: boolean;
    input: ("text" | "image")[];
    cost?: {
        input: number;
        output: number;
        cacheRead?: number;
        cacheWrite?: number;
    };
}
export interface ProviderPreset {
    id: string;
    name: string;
    description: string;
    apiType: "openai-compatible" | "anthropic-messages" | "ollama-native";
    defaultBaseUrl: string;
    requiresApiKey: boolean;
    envApiKeyVar?: string;
    defaultModel?: string;
    models: ModelDefinition[];
    /** If true, the registry will try to auto-discover models on this provider. */
    supportsDiscovery: boolean;
}
export interface RegisteredProvider {
    preset: ProviderPreset;
    config: InitialLLMConfig;
    provider: LLMProvider;
    discoveredModels?: ModelDefinition[];
}
export declare const PROVIDER_PRESETS: Record<string, ProviderPreset>;
export declare function getProviderPreset(id: string): ProviderPreset | undefined;
export declare function listProviderPresets(): ProviderPreset[];
export declare function discoverOllamaModels(baseUrl?: string): Promise<ModelDefinition[]>;
export declare function discoverVllmModels(baseUrl?: string, apiKey?: string): Promise<ModelDefinition[]>;
/**
 * Create an LLMProvider instance from a provider preset and config overrides.
 * All presets currently route through the OpenAI-compatible provider.
 */
export declare function createProviderFromPreset(presetId: string, overrides?: Partial<InitialLLMConfig>): LLMProvider;
export declare class ProviderRegistry {
    private providers;
    register(presetId: string, config: InitialLLMConfig): RegisteredProvider;
    registerCustom(id: string, name: string, config: InitialLLMConfig): RegisteredProvider;
    get(id: string): RegisteredProvider | undefined;
    getProvider(id: string): LLMProvider | undefined;
    list(): RegisteredProvider[];
    has(id: string): boolean;
    discoverModels(presetId: string): Promise<ModelDefinition[]>;
}
export declare function getGlobalRegistry(): ProviderRegistry;
export declare function resetGlobalRegistry(): void;
