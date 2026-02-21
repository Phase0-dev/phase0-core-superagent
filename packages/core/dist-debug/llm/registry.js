import { OpenAIProvider } from "./openai.js";
import { OllamaProvider } from "./ollama.js";
// ────────────────────────────────────────────
// Built-in Provider Presets
// ────────────────────────────────────────────
const OPENAI_PRESET = {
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
const ANTHROPIC_PRESET = {
    id: "anthropic",
    name: "Anthropic",
    description: "Claude 3.5 Sonnet, Claude 3 Opus, Haiku via Anthropic API",
    apiType: "openai-compatible",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    requiresApiKey: true,
    envApiKeyVar: "ANTHROPIC_API_KEY",
    defaultModel: "claude-sonnet-4-20250514",
    models: [
        {
            id: "claude-sonnet-4-20250514", name: "Claude Sonnet 4", contextWindow: 200000, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 3, output: 15 },
        },
        {
            id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet", contextWindow: 200000, maxTokens: 8192,
            reasoning: false, input: ["text", "image"],
            cost: { input: 3, output: 15 },
        },
        {
            id: "claude-3-opus-20240229", name: "Claude 3 Opus", contextWindow: 200000, maxTokens: 4096,
            reasoning: false, input: ["text", "image"],
            cost: { input: 15, output: 75 },
        },
        {
            id: "claude-3-haiku-20240307", name: "Claude 3 Haiku", contextWindow: 200000, maxTokens: 4096,
            reasoning: false, input: ["text"],
            cost: { input: 0.25, output: 1.25 },
        },
    ],
    supportsDiscovery: false,
};
const OLLAMA_PRESET = {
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
const VLLM_PRESET = {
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
const QWEN_PRESET = {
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
const GOOGLE_PRESET = {
    id: "google",
    name: "Google (Gemini)",
    description: "Gemini 2.5 Pro/Flash via Google AI Studio",
    apiType: "openai-compatible",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    requiresApiKey: true,
    envApiKeyVar: "GOOGLE_API_KEY",
    defaultModel: "gemini-2.5-flash-preview-05-20",
    models: [
        {
            id: "gemini-2.5-flash-preview-05-20", name: "Gemini 2.5 Flash", contextWindow: 1048576, maxTokens: 8192,
            reasoning: true, input: ["text", "image"],
            cost: { input: 0.15, output: 0.6 },
        },
        {
            id: "gemini-2.5-pro-preview-05-06", name: "Gemini 2.5 Pro", contextWindow: 1048576, maxTokens: 8192,
            reasoning: true, input: ["text", "image"],
            cost: { input: 1.25, output: 10 },
        },
    ],
    supportsDiscovery: false,
};
// ────────────────────────────────────────────
// Preset Index
// ────────────────────────────────────────────
export const PROVIDER_PRESETS = {
    openai: OPENAI_PRESET,
    anthropic: ANTHROPIC_PRESET,
    ollama: OLLAMA_PRESET,
    vllm: VLLM_PRESET,
    qwen: QWEN_PRESET,
    google: GOOGLE_PRESET,
};
export function getProviderPreset(id) {
    return PROVIDER_PRESETS[id.toLowerCase()];
}
export function listProviderPresets() {
    return Object.values(PROVIDER_PRESETS);
}
export async function discoverOllamaModels(baseUrl) {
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
        const data = (await response.json());
        if (!data.models || data.models.length === 0) {
            return [];
        }
        return data.models.map((m) => {
            const isReasoning = m.name.toLowerCase().includes("r1") ||
                m.name.toLowerCase().includes("reasoning") ||
                m.name.toLowerCase().includes("think");
            return {
                id: m.name,
                name: m.name,
                reasoning: isReasoning,
                input: ["text"],
                cost: { input: 0, output: 0 },
                contextWindow: 128000,
                maxTokens: 8192,
            };
        });
    }
    catch {
        return [];
    }
}
// ────────────────────────────────────────────
// vLLM Discovery
// ────────────────────────────────────────────
export async function discoverVllmModels(baseUrl, apiKey) {
    const url = (baseUrl || VLLM_PRESET.defaultBaseUrl).replace(/\/+$/, "");
    try {
        const headers = {};
        if (apiKey)
            headers["Authorization"] = `Bearer ${apiKey}`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(`${url}/models`, {
            headers,
            signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!response.ok)
            return [];
        const data = (await response.json());
        const models = data.data ?? [];
        return models
            .filter((m) => typeof m.id === "string" && m.id.trim())
            .map((m) => ({
            id: m.id.trim(),
            name: m.id.trim(),
            reasoning: m.id.toLowerCase().includes("r1") || m.id.toLowerCase().includes("think"),
            input: ["text"],
            cost: { input: 0, output: 0 },
            contextWindow: 128000,
            maxTokens: 8192,
        }));
    }
    catch {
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
export function createProviderFromPreset(presetId, overrides) {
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
    const apiKey = overrides?.apiKey ||
        (preset.envApiKeyVar ? process.env[preset.envApiKeyVar] : undefined) ||
        "";
    if (presetId === "ollama") {
        return new OllamaProvider({
            baseUrl: overrides?.baseUrl || preset.defaultBaseUrl,
            model: overrides?.model || preset.defaultModel || "",
            timeoutMs: overrides?.timeoutMs || 120_000,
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
    providers = new Map();
    register(presetId, config) {
        const preset = getProviderPreset(presetId);
        if (!preset) {
            throw new Error(`Unknown provider preset: ${presetId}`);
        }
        const provider = createProviderFromPreset(presetId, config);
        const entry = { preset, config, provider };
        this.providers.set(presetId, entry);
        return entry;
    }
    registerCustom(id, name, config) {
        const preset = {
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
        const entry = { preset, config, provider };
        this.providers.set(id, entry);
        return entry;
    }
    get(id) {
        return this.providers.get(id);
    }
    getProvider(id) {
        return this.providers.get(id)?.provider;
    }
    list() {
        return Array.from(this.providers.values());
    }
    has(id) {
        return this.providers.has(id);
    }
    async discoverModels(presetId) {
        const entry = this.providers.get(presetId);
        if (!entry)
            return [];
        let discovered = [];
        if (presetId === "ollama") {
            discovered = await discoverOllamaModels(entry.config.baseUrl);
        }
        else if (presetId === "vllm") {
            discovered = await discoverVllmModels(entry.config.baseUrl, entry.config.apiKey);
        }
        if (discovered.length > 0) {
            entry.discoveredModels = discovered;
        }
        return discovered;
    }
}
/** Singleton global registry. */
let _globalRegistry = null;
export function getGlobalRegistry() {
    if (!_globalRegistry) {
        _globalRegistry = new ProviderRegistry();
    }
    return _globalRegistry;
}
export function resetGlobalRegistry() {
    _globalRegistry = null;
}
//# sourceMappingURL=registry.js.map