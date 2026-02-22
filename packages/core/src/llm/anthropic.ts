import { LLMProvider, ChatMessage, ChatCompletion } from "./provider.js";

export class AnthropicProvider implements LLMProvider {
    readonly id = "anthropic";
    private apiKey: string;
    private baseUrl: string;
    private model: string;
    private timeoutMs: number;

    isReady(): boolean {
        return !!this.apiKey;
    }

    constructor(config: {
        apiKey?: string;
        baseUrl?: string;
        model?: string;
        timeoutMs?: number;
    }) {
        this.apiKey = config.apiKey || "";
        this.baseUrl = config.baseUrl || "https://api.anthropic.com/v1";
        this.model = config.model || "claude-3-5-sonnet-latest";
        this.timeoutMs = config.timeoutMs || 60000;
    }

    async chat(messages: ChatMessage[], options?: { jsonMode?: boolean }): Promise<ChatCompletion> {
        const url = `${this.baseUrl}/messages`.replace(/([^:])\/\//g, "$1/");

        // Anthropic requires top-level system parameter and handles tools differently.
        const systemPrompt = messages
            .filter(m => m.role === "system")
            .map(m => m.content)
            .join("\n\n");

        // Map roles to Anthropic's strict "user" | "assistant"
        const anthropicMessages = messages
            .filter(m => m.role !== "system")
            .map(m => ({
                role: m.role === "assistant" ? "assistant" : "user",
                content: m.content
            }));

        const body: any = {
            model: this.model,
            max_tokens: 8192,
            messages: anthropicMessages,
        };

        if (systemPrompt) {
            body.system = systemPrompt;
        }

        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const response = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-api-key": this.apiKey,
                    "anthropic-version": "2023-06-01"
                },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(id);

            if (!response.ok) {
                const text = await response.text();
                throw new Error(`Anthropic API error: ${response.status} ${response.statusText} - ${text}`);
            }

            const data = await response.json();

            return {
                id: data.id || `msg_${Date.now()}`,
                object: "chat.completion",
                created: Date.now(),
                model: data.model || this.model,
                choices: [
                    {
                        index: 0,
                        message: {
                            role: "assistant",
                            content: data.content
                                ?.filter((c: any) => c.type === "text")
                                .map((c: any) => c.text)
                                .join("") || "",
                        },
                        finish_reason: data.stop_reason === "max_tokens" ? "length" : "stop",
                    }
                ],
                usage: {
                    prompt_tokens: data.usage?.input_tokens || 0,
                    completion_tokens: data.usage?.output_tokens || 0,
                    total_tokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
                }
            };
        } catch (error) {
            clearTimeout(id);
            if (error instanceof Error && error.name === "AbortError") {
                throw new Error(`Anthropic request timed out after ${this.timeoutMs}ms`);
            }
            throw error;
        }
    }

    async embed(text: string): Promise<number[]> {
        throw new Error("Anthropic does not provide a native embeddings API. Please configure a separate embedding provider.");
    }
}
