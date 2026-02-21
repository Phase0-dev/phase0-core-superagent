/**
 * Hugging Face Inference Providers — OpenAI-compatible chat completions.
 *
 * Uses the Inference Providers API at https://router.huggingface.co/v1
 * Supports thousands of models: Qwen, DeepSeek, Llama, Mistral, etc.
 *
 * Auth: Bearer token (HF_TOKEN or HUGGINGFACE_HUB_TOKEN)
 * Model format: "Qwen/Qwen2.5-7B-Instruct" or "openai/gpt-oss-120b:fastest"
 */
import type { LLMProvider, ChatMessage, ChatCompletion, InitialLLMConfig } from "./provider.js";

const DEFAULT_HF_BASE = "https://router.huggingface.co/v1";
const DEFAULT_MODEL = "Qwen/Qwen2.5-7B-Instruct";
const DEFAULT_TIMEOUT = 90_000;

export class HuggingFaceProvider implements LLMProvider {
  readonly id = "huggingface";
  private apiKey: string;
  private baseUrl: string;
  private model: string;
  private timeoutMs: number;

  constructor(config: InitialLLMConfig) {
    this.apiKey =
      config.apiKey ||
      process.env.HF_TOKEN ||
      process.env.HUGGINGFACE_HUB_TOKEN ||
      "";
    this.baseUrl = config.baseUrl || DEFAULT_HF_BASE;
    this.model = config.model || DEFAULT_MODEL;
    this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT;
  }

  isReady(): boolean {
    return !!this.apiKey;
  }

  async chat(
    messages: ChatMessage[],
    options?: { jsonMode?: boolean }
  ): Promise<ChatCompletion> {
    if (!this.apiKey) {
      throw new Error(
        "Hugging Face API token is required. Set HF_TOKEN or HUGGINGFACE_HUB_TOKEN, or configure in phasezero."
      );
    }

    const cleanBaseUrl = this.baseUrl.replace(/\/+$/, "");
    const url = `${cleanBaseUrl}/chat/completions`;

    const body: Record<string, unknown> = {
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
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const text = await response.text();
        let errorMessage = `Hugging Face API error: ${response.status} ${response.statusText}`;

        try {
          const errorData = JSON.parse(text);
          if (errorData.error?.message) {
            errorMessage += ` - ${errorData.error.message}`;
          } else if (errorData.message) {
            errorMessage += ` - ${errorData.message}`;
          } else {
            errorMessage += ` - ${text.slice(0, 500)}`;
          }
        } catch {
          errorMessage += ` - ${text.slice(0, 500)}`;
        }

        throw new Error(errorMessage);
      }

      const data = (await response.json()) as ChatCompletion;
      return data;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(
          `Hugging Face request timed out after ${this.timeoutMs}ms. Model: ${this.model}.`
        );
      }
      throw error;
    }
  }

  async embed(_text: string): Promise<number[]> {
    throw new Error("Embedding not yet supported by HuggingFace provider. Use OpenAI or Ollama for embeddings.");
  }
}
