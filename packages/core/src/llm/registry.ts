/**
 * LLM Provider Registry: Pluggable, multi-provider LLM backend management.
 *
 * Supports built-in presets (openai, anthropic, ollama, vllm, qwen),
 * auto-discovery of local models, and user-defined custom providers.
 */
import type { LLMProvider, InitialLLMConfig } from "./provider.js";
import { OpenAIProvider } from "./openai.js";
import { OllamaProvider } from "./ollama.js";
import { GoogleProvider } from "./google.js";
import { HuggingFaceProvider } from "./huggingface.js";
import { AnthropicProvider } from "./anthropic.js";

// ────────────────────────────────────────────
// Types
// ────────────────────────────────────────────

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

// ────────────────────────────────────────────
// Built-in Provider Presets
// ────────────────────────────────────────────

const OPENAI_PRESET: ProviderPreset = {
    id: "openai",
    name: "OpenAI",
    description: "GPT-4, GPT-4o, o1, o3 and more via OpenAI API",
    apiType: "openai-compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    requiresApiKey: true,
    envApiKeyVar: "OPENAI_API_KEY",
    defaultModel: "gpt-4o",
    models: [
        {
            id: "gpt-4o", name: "GPT-4o", contextWindow: 128000, maxTokens: 16384,
            reasoning: false, input: ["text", "image"],
            cost: { input: 2.5, output: 10 },
        },
        {
            id: "gpt-4o-mini", name: "GPT-4o Mini", contextWindow: 128000, maxTokens: 16384,
            reasoning: false, input: ["text", "image"],
            cost: { input: 0.15, output: 0.6 },
        },
        {
            id: "gpt-4-turbo-preview", name: "GPT-4 Turbo", contextWindow: 128000, maxTokens: 4096,
            reasoning: false, input: ["text", "image"],
            cost: { input: 10, output: 30 },
        },
        {
            id: "o3-mini", name: "o3-mini", contextWindow: 200000, maxTokens: 100000,
            reasoning: true, input: ["text"],
            cost: { input: 1.1, output: 4.4 },
        },
    ],
    supportsDiscovery: false,
};

const ANTHROPIC_PRESET: ProviderPreset = {
    id: "anthropic",
    name: "Anthropic",
    description: "Claude 3.5 Sonnet, Claude 3 Opus, Haiku via Anthropic API",
    apiType: "anthropic-messages",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    requiresApiKey: true,
    envApiKeyVar: "ANTHROPIC_API_KEY",
    defaultModel: "claude-3-5-sonnet-latest",
    models: [
        {
            id: "claude-3-5-sonnet-latest", name: "Claude 3.5 Sonnet (Latest)", contextWindow: 200000, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 3, output: 15 },
        },
        {
            id: "claude-3-5-haiku-latest", name: "Claude 3.5 Haiku (Latest)", contextWindow: 200000, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 1, output: 5 },
        },
        {
            id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet (2024-10-22)", contextWindow: 200000, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 3, output: 15 },
        },
        {
            id: "claude-3-5-sonnet-20240620", name: "Claude 3.5 Sonnet (Legacy, 2024-06-20)", contextWindow: 200000, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 3, output: 15 },
        },
        {
            id: "claude-3-opus-latest", name: "Claude 3 Opus (Latest)", contextWindow: 200000, maxTokens: 4096,
            reasoning: false, input: ["text", "image"],
            cost: { input: 15, output: 75 },
        },
        {
            id: "claude-3-opus-20240229", name: "Claude 3 Opus (Legacy, 2024-02-29)", contextWindow: 200000, maxTokens: 4096,
            reasoning: false, input: ["text", "image"],
            cost: { input: 15, output: 75 },
        },
        {
            id: "claude-3-sonnet-20240229", name: "Claude 3 Sonnet (Legacy, 2024-02-29)", contextWindow: 200000, maxTokens: 4096,
            reasoning: false, input: ["text", "image"],
            cost: { input: 3, output: 15 },
        },
        {
            id: "claude-3-haiku-20240307", name: "Claude 3 Haiku (Legacy, 2024-03-07)", contextWindow: 200000, maxTokens: 4096,
            reasoning: false, input: ["text"],
            cost: { input: 0.25, output: 1.25 },
        },
    ],
    supportsDiscovery: false,
};

const OLLAMA_PRESET: ProviderPreset = {
    id: "ollama",
    name: "Ollama (Local)",
    description: "Run local models via Ollama — free, no API key needed",
    apiType: "openai-compatible",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    requiresApiKey: false,
    defaultModel: "qwen2.5-coder:7b",
    models: [
        {
            id: "qwen2.5-coder:7b", name: "Qwen 2.5 Coder 7B", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "qwen2.5-coder:14b", name: "Qwen 2.5 Coder 14B", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "qwen2.5-coder:32b", name: "Qwen 2.5 Coder 32B", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "llama3.3:latest", name: "Llama 3.3 70B", contextWindow: 131072, maxTokens: 4096,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "deepseek-r1:latest", name: "DeepSeek R1", contextWindow: 131072, maxTokens: 8192,
            reasoning: true, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "codellama:latest", name: "Code Llama", contextWindow: 100000, maxTokens: 4096,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
    ],
    supportsDiscovery: true,
};

const VLLM_PRESET: ProviderPreset = {
    id: "vllm",
    name: "vLLM Server",
    description: "Self-hosted models via vLLM OpenAI-compatible server",
    apiType: "openai-compatible",
    defaultBaseUrl: "http://127.0.0.1:8000/v1",
    requiresApiKey: false,
    defaultModel: "",
    models: [],
    supportsDiscovery: true,
};

const QWEN_PRESET: ProviderPreset = {
    id: "qwen",
    name: "Qwen (DashScope)",
    description: "Qwen models via Alibaba DashScope API",
    apiType: "openai-compatible",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    requiresApiKey: true,
    envApiKeyVar: "DASHSCOPE_API_KEY",
    defaultModel: "qwen-coder-plus-latest",
    models: [
        {
            id: "qwen-coder-plus-latest", name: "Qwen Coder Plus", contextWindow: 131072, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0.5, output: 2 },
        },
        {
            id: "qwen-max", name: "Qwen Max", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 2, output: 6 },
        },
        {
            id: "qwen-turbo", name: "Qwen Turbo", contextWindow: 131072, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0.3, output: 0.6 },
        },
    ],
    supportsDiscovery: false,
};

const HUGGINGFACE_PRESET: ProviderPreset = {
    id: "huggingface",
    name: "Hugging Face",
    description: "Inference Providers — Qwen, DeepSeek, Llama, Mistral, 1000+ models",
    apiType: "openai-compatible",
    defaultBaseUrl: "https://router.huggingface.co/v1",
    requiresApiKey: true,
    envApiKeyVar: "HF_TOKEN",
    defaultModel: "Qwen/Qwen2.5-7B-Instruct",
    models: [
        {
            id: "Qwen/Qwen2.5-7B-Instruct", name: "Qwen 2.5 7B Instruct", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "Qwen/Qwen2.5-Coder-32B-Instruct", name: "Qwen 2.5 Coder 32B", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "deepseek-ai/DeepSeek-R1", name: "DeepSeek R1 (reasoning)", contextWindow: 64000, maxTokens: 8192,
            reasoning: true, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "meta-llama/Llama-3.1-8B-Instruct", name: "Llama 3.1 8B Instruct", contextWindow: 128000, maxTokens: 4096,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "mistralai/Mistral-7B-Instruct-v0.3", name: "Mistral 7B Instruct", contextWindow: 32768, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
        {
            id: "openai/gpt-oss-120b", name: "GPT-OSS 120B", contextWindow: 131072, maxTokens: 8192,
            reasoning: false, input: ["text"],
            cost: { input: 0, output: 0 },
        },
    ],
    supportsDiscovery: false,
};

const GOOGLE_PRESET: ProviderPreset = {
    id: "google",
    name: "Google (Gemini)",
    description: "Gemini models via Google AI Studio (OpenAI-compatible)",
    apiType: "openai-compatible",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    requiresApiKey: true,
    envApiKeyVar: "GOOGLE_API_KEY",
    defaultModel: "gemini-2.5-flash",
    models: [
        {
            id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", contextWindow: 1048576, maxTokens: 8192,
            reasoning: true, input: ["text", "image"],
            cost: { input: 0.15, output: 0.6 },
        },
        {
            id: "gemini-2.0-flash-001", name: "Gemini 2.0 Flash", contextWindow: 1048576, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 0.15, output: 0.6 },
        },
        {
            id: "gemini-1.5-pro", name: "Gemini 1.5 Pro", contextWindow: 2097152, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 1.25, output: 5 },
        },
        {
            id: "gemini-1.5-flash", name: "Gemini 1.5 Flash", contextWindow: 1048576, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 0.075, output: 0.3 },
        },
    ],
    supportsDiscovery: true,
};

// ────────────────────────────────────────────
// Preset Index
// ────────────────────────────────────────────

export const PROVIDER_PRESETS: Record<string, ProviderPreset> = {
    openai: OPENAI_PRESET,
    anthropic: ANTHROPIC_PRESET,
    ollama: OLLAMA_PRESET,
    vllm: VLLM_PRESET,
    qwen: QWEN_PRESET,
    huggingface: HUGGINGFACE_PRESET,
    google: GOOGLE_PRESET,
};

export function getProviderPreset(id: string): ProviderPreset | undefined {
    return PROVIDER_PRESETS[id.toLowerCase()];
}

export function listProviderPresets(): ProviderPreset[] {
    return Object.values(PROVIDER_PRESETS);
}

// ────────────────────────────────────────────
// Ollama Discovery
// ────────────────────────────────────────────

interface OllamaTagsResponse {
    models: Array<{
        name: string;
        modified_at: string;
        size: number;
        digest: string;
        details?: {
            family?: string;
            parameter_size?: string;
        };
    }>;
}

export async function discoverOllamaModels(baseUrl?: string): Promise<ModelDefinition[]> {
    const apiBase = (baseUrl || OLLAMA_PRESET.defaultBaseUrl).replace(/\/v1\/?$/, "");
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(`${apiBase}/api/tags`, {
            signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!response.ok) {
            return [];
        }

        const data = (await response.json()) as OllamaTagsResponse;
        if (!data.models || data.models.length === 0) {
            return [];
        }

        return data.models.map((m) => {
            const isReasoning =
                m.name.toLowerCase().includes("r1") ||
                m.name.toLowerCase().includes("reasoning") ||
                m.name.toLowerCase().includes("think");
            return {
                id: m.name,
                name: m.name,
                reasoning: isReasoning,
                input: ["text"] as ("text" | "image")[],
                cost: { input: 0, output: 0 },
                contextWindow: 128000,
                maxTokens: 8192,
            };
        });
    } catch {
        return [];
    }
}

// ────────────────────────────────────────────
// Google Discovery
// ────────────────────────────────────────────

export async function discoverGoogleModels(baseUrl: string, apiKey: string): Promise<ModelDefinition[]> {
    // Google's OpenAI-compatible endpoint doesn't have a models list endpoint
    // Users can enter any model ID manually (e.g., gemini-2.5-pro, gemini-1.5-pro)
    // This function validates the API key but returns empty array since Google
    // doesn't expose available models via the OpenAI-compatible API
    try {
        const apiBase = baseUrl.replace(/\/v1beta\/openai\/?$/, "").replace(/\/v1\/openai\/?$/, "");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);

        // Try to validate API key by making a simple request
        const testUrl = `${apiBase}/v1beta/models?key=${apiKey}`;
        const response = await fetch(testUrl, {
            signal: controller.signal,
        });
        clearTimeout(timeout);

        // Google doesn't expose models via OpenAI-compatible endpoint
        // Return empty array - users can enter any model ID manually
        return [];
    } catch {
        // Return empty - manual entry will be available
        return [];
    }
}

// ────────────────────────────────────────────
// vLLM Discovery
// ────────────────────────────────────────────

export async function discoverVllmModels(baseUrl?: string, apiKey?: string): Promise<ModelDefinition[]> {
    const url = (baseUrl || VLLM_PRESET.defaultBaseUrl).replace(/\/+$/, "");
    try {
        const headers: Record<string, string> = {};
        if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(`${url}/models`, {
            headers,
            signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!response.ok) return [];

        const data = (await response.json()) as { data?: Array<{ id?: string }> };
        const models = data.data ?? [];

        return models
            .filter((m) => typeof m.id === "string" && m.id.trim())
            .map((m) => ({
                id: m.id!.trim(),
                name: m.id!.trim(),
                reasoning: m.id!.toLowerCase().includes("r1") || m.id!.toLowerCase().includes("think"),
                input: ["text"] as ("text" | "image")[],
                cost: { input: 0, output: 0 },
                contextWindow: 128000,
                maxTokens: 8192,
            }));
    } catch {
        return [];
    }
}

// ────────────────────────────────────────────
// Provider Factory
// ────────────────────────────────────────────

/**
 * Create an LLMProvider instance from a provider preset and config overrides.
 * All presets currently route through the OpenAI-compatible provider.
 */
export function createProviderFromPreset(
    presetId: string,
    overrides?: Partial<InitialLLMConfig>,
): LLMProvider {
    const preset = getProviderPreset(presetId);

    if (!preset) {
        // Custom / unknown provider — use OpenAI-compatible with user config
        return new OpenAIProvider({
            apiKey: overrides?.apiKey,
            baseUrl: overrides?.baseUrl,
            model: overrides?.model,
            timeoutMs: overrides?.timeoutMs,
        });
    }

    const apiKey =
        overrides?.apiKey ||
        (preset.envApiKeyVar ? process.env[preset.envApiKeyVar] : undefined) ||
        "";

    if (presetId === "ollama") {
        return new OllamaProvider({
            baseUrl: overrides?.baseUrl || preset.defaultBaseUrl,
            model: overrides?.model || preset.defaultModel || "",
            timeoutMs: overrides?.timeoutMs || 600_000,
        });
    }

    if (presetId === "huggingface") {
        return new HuggingFaceProvider({
            apiKey,
            baseUrl: overrides?.baseUrl || preset.defaultBaseUrl,
            model: overrides?.model || preset.defaultModel || "",
            timeoutMs: overrides?.timeoutMs || 90_000,
        });
    }

    if (presetId === "google") {
        return new GoogleProvider({
            apiKey,
            baseUrl: overrides?.baseUrl || preset.defaultBaseUrl,
            model: overrides?.model || preset.defaultModel || "",
            timeoutMs: overrides?.timeoutMs || 60_000,
        });
    }

    if (presetId === "anthropic") {
        return new AnthropicProvider({
            apiKey,
            baseUrl: overrides?.baseUrl || preset.defaultBaseUrl,
            model: overrides?.model || preset.defaultModel || "",
            timeoutMs: overrides?.timeoutMs || 60_000,
        });
    }

    return new OpenAIProvider({
        apiKey,
        baseUrl: overrides?.baseUrl || preset.defaultBaseUrl,
        model: overrides?.model || preset.defaultModel || "",
        timeoutMs: overrides?.timeoutMs || 60_000,
    });
}

// ────────────────────────────────────────────
// Registry
// ────────────────────────────────────────────

export class ProviderRegistry {
    private providers: Map<string, RegisteredProvider> = new Map();

    register(presetId: string, config: InitialLLMConfig): RegisteredProvider {
        const preset = getProviderPreset(presetId);
        if (!preset) {
            throw new Error(`Unknown provider preset: ${presetId}`);
        }
        const provider = createProviderFromPreset(presetId, config);
        const entry: RegisteredProvider = { preset, config, provider };
        this.providers.set(presetId, entry);
        return entry;
    }

    registerCustom(id: string, name: string, config: InitialLLMConfig): RegisteredProvider {
        const preset: ProviderPreset = {
            id,
            name,
            description: `Custom provider: ${name}`,
            apiType: "openai-compatible",
            defaultBaseUrl: config.baseUrl || "",
            requiresApiKey: !!config.apiKey,
            defaultModel: config.model || "",
            models: [],
            supportsDiscovery: false,
        };
        const provider = new OpenAIProvider(config);
        const entry: RegisteredProvider = { preset, config, provider };
        this.providers.set(id, entry);
        return entry;
    }

    get(id: string): RegisteredProvider | undefined {
        return this.providers.get(id);
    }

    getProvider(id: string): LLMProvider | undefined {
        return this.providers.get(id)?.provider;
    }

    list(): RegisteredProvider[] {
        return Array.from(this.providers.values());
    }

    has(id: string): boolean {
        return this.providers.has(id);
    }

    async discoverModels(presetId: string): Promise<ModelDefinition[]> {
        const entry = this.providers.get(presetId);
        if (!entry) return [];

        let discovered: ModelDefinition[] = [];
        if (presetId === "ollama") {
            discovered = await discoverOllamaModels(entry.config.baseUrl);
        } else if (presetId === "vllm") {
            discovered = await discoverVllmModels(entry.config.baseUrl, entry.config.apiKey);
        }
        if (discovered.length > 0) {
            entry.discoveredModels = discovered;
        }
        return discovered;
    }
}

/** Singleton global registry. */
let _globalRegistry: ProviderRegistry | null = null;

export function getGlobalRegistry(): ProviderRegistry {
    if (!_globalRegistry) {
        _globalRegistry = new ProviderRegistry();
    }
    return _globalRegistry;
}

export function resetGlobalRegistry(): void {
    _globalRegistry = null;
}
