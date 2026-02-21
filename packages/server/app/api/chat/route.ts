import {
  consumeStream,
  convertToModelMessages,
  streamText,
  UIMessage,
} from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
// @ts-ignore
import { createOllama } from "ollama-ai-provider"; // Using community provider or fetch

import { getRuntime } from "../../../lib/runtime";

export const maxDuration = 60;

export async function POST(req: Request) {
  const runtime = getRuntime();
  const config = runtime.config;

  const {
    messages,
    model: requestedModel,
    mode,
  }: {
    messages: UIMessage[];
    model: string;
    mode: string;
  } = await req.json();

  const systemPrompts: Record<string, string> = {
    general:
      "You are DevControl AI, a highly capable development assistant. You help with coding, debugging, architecture, and general software engineering questions. Be concise, precise, and provide code examples when relevant. Use markdown formatting for code blocks and structure.",
    code: "You are DevControl AI in Code Mode. Focus exclusively on writing, reviewing, and optimizing code. Always provide complete, working code examples with proper syntax highlighting. Explain your code choices briefly. Use markdown code blocks with language identifiers.",
    debug:
      "You are DevControl AI in Debug Mode. You are an expert debugger. When given code or error descriptions, systematically analyze potential issues, suggest fixes, and explain root causes. Walk through the debugging process step by step. Use markdown formatting.",
    architect:
      "You are DevControl AI in Architect Mode. Focus on system design, architecture patterns, scalability, and best practices. Provide high-level overviews with diagrams described in text, trade-off analyses, and technology recommendations. Use markdown formatting.",
  };

  const useThinking = mode === "debug" || mode === "architect";

  // Determined provider based on config
  // Default to OpenAI if not set, or fall back to what's requested in UI if compatible
  // Actually, we should probably respect config.llm settings primarily, but UI allows model selection.
  // We'll support OpenAI and Anthropic dynamically based on env or keys.

  let provider;
  const modelId = requestedModel || config.llm?.model || "gpt-4o";

  if (modelId.startsWith("claude")) {
    // Anthropic
    const anthropic = createAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY || (config.llm?.provider === 'anthropic' ? config.llm.apiKey : undefined),
    });
    provider = anthropic(modelId);
  } else if (modelId.startsWith("ollama") || config.llm?.provider === "ollama") {
    // Ollama
    // simple fallback using openai-compatible endpoint of ollama if lazy
    const openai = createOpenAI({
      baseURL: config.llm?.baseUrl || "http://localhost:11434/v1",
      apiKey: "ollama", // dummy
    });
    provider = openai(modelId.replace("ollama/", ""));
  } else {
    // OpenAI default
    const openai = createOpenAI({
      apiKey: process.env.OPENAI_API_KEY || (config.llm?.provider === 'openai' ? config.llm.apiKey : undefined),
      baseURL: config.llm?.baseUrl
    });
    provider = openai(modelId.replace("openai/", ""));
  }

  const result = streamText({
    model: provider,
    system: systemPrompts[mode] || systemPrompts.general,
    messages: await convertToModelMessages(messages),
    abortSignal: req.signal,
    // reasoning/thinking params if supported by provider (e.g. o1)
  });

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    consumeSseStream: consumeStream,
  });
}
