export type ChatRole = "system" | "user" | "assistant" | "tool";

export interface ChatMessage {
  role: ChatRole;
  content: string;
  name?: string;
}

export interface ChatCompletion {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: ChatChoice[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface ChatChoice {
  index: number;
  message: ChatMessage;
  finish_reason: "stop" | "length" | "content_filter" | "tool_calls" | "null";
}

export interface InitialLLMConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  embeddingModel?: string;
  timeoutMs?: number;
}

/**
 * Pluggable interface for LLM backends (OpenAI, Ollama, etc.).
 * Focus on chat completions as the primary interaction mode.
 */
export interface LLMProvider {
  id: string;

  /**
   * Complete a chat conversation.
   */
  chat(messages: ChatMessage[], options?: { jsonMode?: boolean }): Promise<ChatCompletion>;

  /**
   * Generate an embedding for specific text.
   * Returns a vector of numbers.
   */
  embed(text: string): Promise<number[]>;

  /**
   * Check if the provider is configured and ready.
   */
  isReady(): boolean;
}
