export { loadConfig, writeConfig, loadConfigMd, loadAgentFiles } from "./config/io.js";
export type { AgentDefinition } from "./config/io.js";
export type { PhaseZeroConfig } from "./config/schema.js";
export * from "./agent/index.js";
export { createAgent, Agent } from "./agent/agent.js";
export {
    resolveConfigPath,
    createDefaultConfig,
    resolveGlobalConfigMd,
    resolveProjectConfigMd,
    resolveGlobalAgentsDir,
    resolveProjectAgentsDir,
    resolveGlobalSkillsDir,
    resolveProjectSkillsDir,
    resolveGlobalPhaseZeroDir,
    resolveProjectPhaseZeroDir,
} from "./config/paths.js";
export { ensureAgentWorkspace, ensureGlobalPhaseZero } from "./agent/workspace.js";
export type { ExecutionTier } from "./agent/controller/complexity-router.js";
export { loadSkillDescriptors } from "./skills/registry/loader.js";
export { runBootstrapCycle } from "./agent/bootstrap.js";

// Execution Gateway
export { executeUserRequest } from "./agent/execution/gateway.js";
export type { ExecutionRequest, ExecutionResponse, ExecutionErrorCode } from "./agent/execution/gateway.js";

// Runtime Orchestrator (bootstrap)
export { bootstrapRuntime } from "./agent/execution/orchestrator.js";
export type { RuntimeContext, BootstrapDiagnostic } from "./agent/execution/orchestrator.js";

// Conversational (lightweight direct chat)
export { runConversational } from "./agent/conversational.js";
export type { ConversationalResult } from "./agent/conversational.js";

// LLM Provider System
export { OpenAIProvider } from "./llm/openai.js";
export { OllamaProvider } from "./llm/ollama.js";
export { GoogleProvider } from "./llm/google.js";
export { HuggingFaceProvider } from "./llm/huggingface.js";
export { AnthropicProvider } from "./llm/anthropic.js";
export type { LLMProvider, InitialLLMConfig, ChatMessage, ChatCompletion } from "./llm/provider.js";
export {
    ProviderRegistry,
    getGlobalRegistry,
    resetGlobalRegistry,
    createProviderFromPreset,
    getProviderPreset,
    listProviderPresets,
    discoverOllamaModels,
    discoverGoogleModels,
    discoverVllmModels,
    PROVIDER_PRESETS,
} from "./llm/registry.js";
export type {
    ProviderPreset,
    ModelDefinition,
    RegisteredProvider,
} from "./llm/registry.js";
