import path from "node:path";
import fs from "node:fs/promises";
import type { ContextChunk, TranscriptMessage, BudgetState } from "../types.js";
import type { PhaseZeroConfig } from "../../config/schema.js";
import { loadConfigMd, loadAgentFiles } from "../../config/io.js";
import {
  resolveGlobalPhaseZeroDir,
  resolveProjectPhaseZeroDir,
} from "../../config/paths.js";
import { retrieveRelevantFiles, type RetrievedChunk } from "../memory/retrieval.js";

import { pruneSessionForContext } from "../context/pruner.js";
import type { WorkingSet } from "../context/working-set.js";
import type { LLMProvider } from "../../llm/provider.js";
import type { SkillDescriptor } from "../../skills/registry/types.js";
import { getRelevantToolDefinitions, TOOL_COUNT_THRESHOLD } from "../tools/tool-search.js";
import type { MemoryManager } from "../memory/manager.js";

// ─── Token Estimation ────────────────────────────────────────────────────────

const CHARS_PER_TOKEN = 4;

function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

// ─── Content Truncation ──────────────────────────────────────────────────────

/** Truncate long files with head + tail strategy (OpenClaw-style). */
function truncateHeadTail(content: string, maxChars: number): string {
  if (content.length <= maxChars) return content;
  const headRatio = 0.7;
  const tailRatio = 0.3;
  const head = Math.floor(maxChars * headRatio);
  const tail = Math.floor(maxChars * tailRatio);
  return (
    content.slice(0, head) +
    "\n\n[... content trimmed to fit context budget ...]\n\n" +
    content.slice(-tail)
  );
}

/** Read a file if it exists, return null otherwise. */
async function readFileOrNull(filePath: string): Promise<string | null> {
  try {
    const content = await fs.readFile(filePath, "utf-8");
    return content.trim() || null;
  } catch {
    return null;
  }
}

// ─── Scoped Bootstrap Files ──────────────────────────────────────────────────

/**
 * Bootstrap files that live INSIDE .phasezero/ directories.
 * Loaded from both global (~/.phasezero/) and project (./.phasezero/).
 * Project scope files are loaded after global, giving them higher visibility.
 */
const BOOTSTRAP_FILES: Array<{
  filename: string;
  source: ContextChunk["source"];
  priority: number;
}> = [
    { filename: "IDENTITY.md", source: "IDENTITY", priority: 95 },
    { filename: "TOOLS.md", source: "TOOLS", priority: 85 },
    { filename: "USER.md", source: "USER", priority: 80 },
    { filename: "AGENTS.md", source: "AGENTS", priority: 70 },
  ];

/**
 * Load a bootstrap file from both scopes (global then project).
 * Files are only loaded from inside .phasezero/ directories — never from project root.
 */
async function loadScopedBootstrapFile(
  filename: string,
  projectRoot: string,
  maxChars: number,
): Promise<{ global: string | null; project: string | null }> {
  const globalPath = path.join(resolveGlobalPhaseZeroDir(), filename);
  const projectPath = path.join(resolveProjectPhaseZeroDir(projectRoot), filename);

  const [globalContent, projectContent] = await Promise.all([
    readFileOrNull(globalPath),
    readFileOrNull(projectPath),
  ]);

  return {
    global: globalContent ? truncateHeadTail(globalContent, maxChars) : null,
    project: projectContent ? truncateHeadTail(projectContent, maxChars) : null,
  };
}

// ─── Build Context Options ───────────────────────────────────────────────────

export interface BuildContextOptions {
  projectRoot: string;
  prompt: string;
  config: PhaseZeroConfig;
  /** Session history messages to include. */
  sessionHistory?: TranscriptMessage[];
  /** Recent interaction logs for continuity. */
  recentLogs?: Array<{ prompt: string; output?: string; timestamp: string }>;
  /** Active working set: files touched during current run. */
  workingSet?: WorkingSet;
  /** LLM provider for optional advanced features. */
  llmProvider?: LLMProvider;
  /** Pre-computed compaction summary (from previous context overflow). */
  compactionSummary?: string;
  /** Budget state for adaptive behavior. */
  budget?: BudgetState;
  /** Session ID for log retrieval. */
  sessionId?: string;
  /** Max tokens for the entire context window. */
  maxContextTokens?: number;
  /** Available skills/tools for context injection. */
  skills?: Map<string, SkillDescriptor>;
  /** Advanced memory manager (vector + keyword + scoped retrieval). */
  memoryManager?: import("../memory/manager.js").MemoryManager;
  /** Trace logger to record memory retrievals. */
  traceLogger?: import("../execution/trace.js").ExecutionTraceLogger;
  /** Current step index for tracing. */
  stepIndex?: number;
}

export async function buildContextChunks(options: BuildContextOptions): Promise<ContextChunk[]> {
  const {
    projectRoot,
    prompt,
    config,
    sessionHistory = [],
    recentLogs = [],
    workingSet,
    compactionSummary,
    maxContextTokens = config.contextSize || 8192,
  } = options;

  const resolvedRoot = path.resolve(projectRoot);
  const maxBootstrapChars = config.bootstrapMaxChars ?? 20_000;
  const chunks: ContextChunk[] = [];

  // ─── Phase 1: Two-Scope Config + Bootstrap Files ─────────────────────────
  // All files loaded from inside .phasezero/ directories only.
  // Global = identity (how PhaseZero thinks)
  // Project = intelligence (what PhaseZero knows)

  const [configMd, agentDefs] = await Promise.all([
    loadConfigMd(resolvedRoot),
    loadAgentFiles(resolvedRoot),
  ]);

  // Global config.md — identity, universal behavior
  if (configMd.global) {
    const content = truncateHeadTail(configMd.global, maxBootstrapChars);
    chunks.push({
      source: "SOUL",
      content: `# Global Configuration\n${content}`,
      estimatedTokens: estimateTokens(content),
      priority: 100,
    });
  }

  // Project config.md — intelligence, repository-specific
  if (configMd.project) {
    const content = truncateHeadTail(configMd.project, maxBootstrapChars);
    chunks.push({
      source: "USER",
      content: `# Project Configuration\n${content}`,
      estimatedTokens: estimateTokens(content),
      priority: 90,
    });
  }

  // Load scoped bootstrap files from inside .phasezero/ directories
  const bootstrapResults = await Promise.all(
    BOOTSTRAP_FILES.map(async (bf) => {
      const scoped = await loadScopedBootstrapFile(bf.filename, resolvedRoot, maxBootstrapChars);
      return { ...bf, scoped };
    }),
  );

  for (const result of bootstrapResults) {
    // Global scope file
    if (result.scoped.global) {
      chunks.push({
        source: result.source,
        content: `# Global ${result.filename}\n${result.scoped.global}`,
        estimatedTokens: estimateTokens(result.scoped.global),
        priority: result.priority,
      });
    }
    // Project scope file (loaded after global — higher visibility)
    if (result.scoped.project) {
      chunks.push({
        source: result.source,
        content: `# Project ${result.filename}\n${result.scoped.project}`,
        estimatedTokens: estimateTokens(result.scoped.project),
        priority: result.priority + 1, // Slightly higher so project appears after global
      });
    }
  }

  // Agent definitions from agents/ directories (merged, project overrides global)
  if (agentDefs.length > 0) {
    const agentsContent = agentDefs
      .map((a) => `## Agent: ${a.id} (${a.scope})\n${a.content}`)
      .join("\n\n---\n\n");
    const trimmed = truncateHeadTail(agentsContent, maxBootstrapChars);
    chunks.push({
      source: "AGENTS",
      content: `# Agent Definitions\n${trimmed}`,
      estimatedTokens: estimateTokens(trimmed),
      priority: 68,
    });
  }

  // ─── Phase 2: Parallel Retrieval (Codebase + Memory) ─────────────────────

  const retrievalEnabled = config.retrievalEnabled !== false;
  const topK = config.retrievalTopK ?? 10;
  const charBudget = config.retrievalCharBudget ?? 50_000;

  // Codebase retrieval (always uses file-level retrieval)
  const codeChunksResult = await (retrievalEnabled
    ? retrieveRelevantFiles({
      projectRoot: resolvedRoot,
      query: prompt,
      topK,
      charBudget,
      activePaths: workingSet?.toArray() ?? [],
    })
    : Promise.resolve([] as RetrievedChunk[]));

  if (codeChunksResult.length > 0) {
    const codeContent = codeChunksResult.map((c) => c.content).join("\n\n");
    chunks.push({
      source: "RETRIEVED",
      content: `# Relevant Code\n${codeContent}`,
      estimatedTokens: estimateTokens(codeContent),
      priority: 60,
    });
  }

  // Memory retrieval: use MemoryManager when available (vector + keyword + scoped)
  // ─── Phase 2: User Configuration & Memory Injection ──────────────────────

  let memoryContext = "";

  if (options.memoryManager) {
    try {
      memoryContext = await options.memoryManager.retrieveContext(prompt, maxContextTokens);
      const parts = memoryContext.split("##").length - 1;
      options.traceLogger?.logMemoryRetrieval(options.stepIndex ?? 0, prompt, parts > 0 ? parts : 1);
    } catch (e) {
      options.traceLogger?.logMemoryRetrieval(options.stepIndex ?? 0, prompt, 0);
    }
  }

  if (memoryContext && memoryContext.trim()) {
    chunks.push({
      source: "MEMORY",
      content: `# Memory\n${memoryContext}`,
      estimatedTokens: estimateTokens(memoryContext),
      priority: 75,
    });
  }

  // ─── Phase 2.5: Auto-Learned Memory (MEMORY.md) ────────────────────────

  try {
    const autoMemoryPath = path.join(resolvedRoot, ".phasezero", "MEMORY.md");
    const autoMemory = await fs.readFile(autoMemoryPath, "utf-8");
    if (autoMemory.trim()) {
      const content = truncateHeadTail(autoMemory, Math.floor(maxBootstrapChars * 0.5));
      chunks.push({
        source: "MEMORY",
        content: content,
        estimatedTokens: estimateTokens(content),
        priority: 70, // Slightly lower than active memory/retrieval, but still high
      });
    }
  } catch {
    // Non-fatal if MEMORY.md does not exist yet
  }

  // ─── Phase 3: Working Set (files touched during current run) ─────────────

  if (workingSet && workingSet.toArray().length > 0) {
    const wsFiles = workingSet.toArray();
    const wsContent = `# Active Working Set\nFiles touched during this run:\n${wsFiles.map((f) => `- ${f}`).join("\n")}`;
    chunks.push({
      source: "WORKING_SET",
      content: wsContent,
      estimatedTokens: estimateTokens(wsContent),
      priority: 65,
    });
  }

  // ─── Phase 3.5: Tool Definitions (Semantic Search) ─────────────────────
  // When skills are provided, inject relevant tool definitions into context.
  // Uses semantic search to select only relevant tools when count > threshold.

  if (options.skills && options.skills.size > 0) {
    const toolDefs = getRelevantToolDefinitions(
      prompt,
      options.skills,
    );
    if (toolDefs.content.trim()) {
      const toolNote = toolDefs.selectedCount < toolDefs.totalCount
        ? `\n_Showing ${toolDefs.selectedCount} of ${toolDefs.totalCount} tools (most relevant to your query)._\n`
        : "";
      chunks.push({
        source: "TOOLS" as ContextChunk["source"],
        content: toolDefs.content + toolNote,
        estimatedTokens: estimateTokens(toolDefs.content),
        priority: 82, // Between bootstrap files and memory
      });
    }
  }

  // ─── Phase 4: Session History (with compaction guard) ────────────────────

  if (compactionSummary) {
    // Insert compaction summary as highest-priority history
    chunks.push({
      source: "COMPACTION_SUMMARY",
      content: `# Prior Conversation Summary\n${compactionSummary}`,
      estimatedTokens: estimateTokens(compactionSummary),
      priority: 50,
    });
  }

  if (sessionHistory.length > 0) {
    const maxTurns = config.sessionHistoryTurns ?? 20;
    const maxHistoryChars = Math.floor(maxContextTokens * CHARS_PER_TOKEN * 0.3); // 30% of context for history
    const pruned = pruneSessionForContext({
      messages: sessionHistory,
      maxTurns,
      maxChars: maxHistoryChars,
      softTrimToolResultChars: 4000,
    });

    if (pruned.length > 0) {
      const historyText = pruned
        .map((m) => `[${m.role}] ${m.content}`)
        .join("\n\n");
      chunks.push({
        source: "SESSION",
        content: `# Session History\n${historyText}`,
        estimatedTokens: estimateTokens(historyText),
        priority: 45,
      });
    }
  }

  // ─── Phase 5: Recent Logs (continuity) ───────────────────────────────────

  if (recentLogs.length > 0) {
    const logsToShow = recentLogs.slice(-5);
    const logsText = logsToShow
      .map(
        (l) =>
          `[${l.timestamp}] Prompt: ${l.prompt.slice(0, 200)}${l.prompt.length > 200 ? "..." : ""}` +
          (l.output ? `\n  Output: ${l.output.slice(0, 300)}${l.output.length > 300 ? "..." : ""}` : ""),
      )
      .join("\n\n");
    chunks.push({
      source: "LOG",
      content: `# Recent Activity\n${logsText}`,
      estimatedTokens: estimateTokens(logsText),
      priority: 30,
    });
  }

  // ─── Phase 6: Task context (the current prompt itself) ───────────────────

  chunks.push({
    source: "TASK",
    content: `# Current Task\n${prompt}`,
    estimatedTokens: estimateTokens(prompt),
    priority: 90, // High priority — the actual task
  });

  return chunks;
}

// ─── Context Assembly ────────────────────────────────────────────────────────

/**
 * Per-source budget caps: max share of context window per category.
 * Prevents any single source from monopolizing the context.
 * Sum intentionally exceeds 1.0 — not all sources are present in every build.
 */
const SOURCE_BUDGET_CAPS: Record<string, number> = {
  SOUL: 0.10,              // Global identity config
  USER: 0.08,              // Project config
  AGENTS: 0.05,            // Agent definitions
  MEMORY: 0.22,            // Long-term + short-term memory
  RETRIEVED: 0.18,         // Codebase retrieval
  TOOLS: 0.07,             // Tool definitions
  WORKING_SET: 0.02,       // Active files list
  SESSION: 0.25,           // Session history
  COMPACTION_SUMMARY: 0.08, // Compaction summary
  TASK: 0.10,              // User prompt
  LOG: 0.05,               // Recent activity logs
  IDENTITY: 0.05,          // Sub-agent identity
};

/**
 * Assemble context chunks into a single string, respecting token budget.
 * Higher-priority chunks are included first; lower-priority chunks are
 * progressively trimmed or dropped to fit.
 * Per-source caps prevent any category from monopolizing the window.
 */
export function assembleContext(chunks: ContextChunk[], maxContextTokens: number): string {
  // Sort by priority descending
  const sorted = [...chunks].sort((a, b) => b.priority - a.priority);

  // Track per-source consumption
  const sourceTokensUsed: Record<string, number> = {};
  let totalTokens = 0;
  const included: string[] = [];

  for (const chunk of sorted) {
    // Per-source budget cap
    const sourceKey = chunk.source;
    const maxSourceTokens = Math.floor(maxContextTokens * (SOURCE_BUDGET_CAPS[sourceKey] ?? 0.10));
    const sourceUsed = sourceTokensUsed[sourceKey] ?? 0;
    const sourceRemaining = maxSourceTokens - sourceUsed;

    if (sourceRemaining <= 0) continue; // This source already hit its cap

    // Global budget check
    const globalRemaining = maxContextTokens - totalTokens;
    if (globalRemaining <= 0) break;

    // Effective available tokens: min of source cap remaining and global remaining
    const effectiveRemaining = Math.min(sourceRemaining, globalRemaining);

    if (chunk.estimatedTokens <= effectiveRemaining) {
      // Chunk fits entirely
      included.push(chunk.content);
      totalTokens += chunk.estimatedTokens;
      sourceTokensUsed[sourceKey] = sourceUsed + chunk.estimatedTokens;
    } else if (effectiveRemaining > 100) {
      // Truncate to fit within budget
      const maxChars = effectiveRemaining * CHARS_PER_TOKEN;
      const truncated = truncateHeadTail(chunk.content, maxChars);
      const truncTokens = estimateTokens(truncated);
      included.push(truncated);
      totalTokens += truncTokens;
      sourceTokensUsed[sourceKey] = sourceUsed + truncTokens;
    }
    // else: not enough room, skip
  }

  return included.join("\n\n---\n\n");
}

// ─── Compaction Guard ────────────────────────────────────────────────────────

/**
 * Check if context needs compaction (history oversized relative to window).
 * Returns true if session history alone would consume >50% of context budget.
 */
export function needsCompaction(
  sessionHistory: TranscriptMessage[],
  maxContextTokens: number,
  maxHistoryShare = 0.5,
): boolean {
  const historyTokens = sessionHistory.reduce(
    (sum, m) => sum + estimateTokens(m.content),
    0,
  );
  return historyTokens > maxContextTokens * maxHistoryShare;
}

/**
 * Compaction: summarize old messages to free context window.
 * Uses the first 40% of messages as the compaction target.
 * Falls back to simple truncation if LLM is unavailable.
 */
export async function compactSessionHistory(
  messages: TranscriptMessage[],
  maxContextTokens: number,
  llmProvider?: LLMProvider,
): Promise<{ summary: string; retained: TranscriptMessage[] }> {
  if (messages.length <= 4) {
    // Too few messages to compact
    return { summary: "", retained: messages };
  }

  // Split: compact the first ~40% of messages
  const splitPoint = Math.max(2, Math.floor(messages.length * 0.4));
  const toCompact = messages.slice(0, splitPoint);
  const toRetain = messages.slice(splitPoint);

  // Generate summary
  const compactText = toCompact
    .map((m) => `[${m.role}] ${m.content.slice(0, 500)}`)
    .join("\n");

  if (llmProvider) {
    try {
      const summaryCompletion = await llmProvider.chat([
        {
          role: "system",
          content:
            "Summarize the following conversation history concisely. Preserve: decisions made, files modified, errors encountered, TODOs, open questions, and key constraints. Output only the summary.",
        },
        { role: "user", content: compactText },
      ]);
      const summary = summaryCompletion.choices[0]?.message?.content || "";
      if (summary.trim()) {
        return { summary: summary.trim(), retained: toRetain };
      }
    } catch {
      // LLM summary failed, fall through to heuristic
    }
  }

  // Heuristic fallback: extract key lines
  const keyLines: string[] = [];
  for (const m of toCompact) {
    if (m.role === "user") {
      keyLines.push(`User asked: ${m.content.slice(0, 100)}`);
    } else if (m.role === "assistant" && m.content.length > 50) {
      keyLines.push(`Agent responded: ${m.content.slice(0, 100)}`);
    }
  }
  const fallbackSummary =
    `Prior conversation (${toCompact.length} messages compacted):\n` +
    keyLines.slice(0, 10).join("\n");

  return { summary: fallbackSummary, retained: toRetain };
}
