/**
 * Prompt Complexity Router: Hybrid heuristic + LLM classifier for execution tier routing.
 *
 * OpenClaw-aligned architecture:
 *   Tier 0 = Direct conversational response (greetings, acknowledgments, simple questions)
 *   Tier 1 = Lightweight structured execution (single concept, bounded scope, few tools)
 *   Tier 2 = Full autonomous agent loop (multi-step, complex, requires planning)
 *
 * Routing strategy:
 *   1. Fast heuristic pass using patterns, keywords, length signals
 *   2. Optional small-model LLM fallback for ambiguous (medium confidence) cases
 *   3. Config-level overrides (force tier, power level adjustments)
 *
 * Hard rule: NEVER over-reflect trivial prompts. NEVER under-equip complex ones.
 */

import type { PhaseZeroConfig } from "../../config/schema.js";

export type ExecutionTier = 0 | 1 | 2;

export interface RouteResult {
  tier: ExecutionTier;
  reason: string;
  confidence: number; // 0.0 - 1.0
}

// ─── Pattern Banks ───────────────────────────────────────────────────────────

const GREETING_PATTERNS = /^(hi|hello|hey|howdy|yo|sup|good\s+(morning|afternoon|evening)|thanks|thank\s+you|bye|goodbye|cheers|g'day|see\s+you|later|ok|okay|cool|nice|great|got\s+it|understood|sure|alright|noted|roger|ack)\b/i;

const SIMPLE_QUESTION_PATTERNS = /^(what\s+is|who\s+is|what\s+are|when\s+was|where\s+is|can\s+you\s+explain|explain|define|tell\s+me\s+about|what\s+does)\b/i;

const TIER2_ACTION_VERBS = [
  "refactor", "rewrite", "redesign", "architect", "implement from scratch",
  "build a system", "create a full", "migrate", "set up infrastructure",
  "integrate", "orchestrate", "automate end-to-end", "debug complex",
  "reverse engineer", "design architecture", "write comprehensive tests",
  "overhaul", "rebuild", "modularize", "decouple", "audit entire",
];

const TIER1_ACTION_VERBS = [
  "create", "generate", "write", "add", "remove", "update", "modify",
  "fix", "change", "find", "search", "list", "read", "show", "explain",
  "run", "execute", "test", "install", "configure", "optimize",
  "improve", "analyze", "check", "verify", "format", "rename",
  "move", "copy", "delete", "build", "deploy", "setup",
];

const FILE_INDICATORS = /(\.[a-z]{1,5}$|\.\/|\.\.\/|src\/|lib\/|test\/|spec\/|packages\/|node_modules|package\.json|tsconfig|\.config\.|\.yaml|\.yml|\.toml|\.env|Dockerfile|Makefile|\.gitignore)/i;

const CODE_INDICATORS = /\b(function|class|interface|type\s|const\s|let\s|var\s|import\s|export\s|async\s|await\s|return\s|if\s*\(|for\s*\(|while\s*\(|switch\s*\(|try\s*{|catch\s*\(|module\.exports|require\s*\()\b/;

const MULTI_STEP_INDICATORS = [
  "step by step", "first", "then", "after that", "and then",
  "multi-step", "multiple files", "across files", "end-to-end",
  "full stack", "entire", "all of", "comprehensive",
  "including tests", "with documentation", "and also",
  "both", "as well as", "along with",
];

const COMPLEXITY_MARKERS = [
  "architecture", "design pattern", "system design", "production",
  "scalable", "distributed", "microservice", "monorepo",
  "ci/cd", "pipeline", "kubernetes", "docker compose",
  "database schema", "api design", "authentication",
  "authorization", "caching strategy", "event-driven",
  "real-time", "websocket", "streaming",
];

// ─── Heuristic Router ────────────────────────────────────────────────────────

export function routePrompt(prompt: string, _config?: PhaseZeroConfig): RouteResult {
  const normalized = prompt.trim();
  const lower = normalized.toLowerCase();

  // Strip common conversational filler at start
  const fillerRegex = /^(yeah|ok|okay|so|well|um|uh|right|now)\b[\s,]*/i;
  let cleanPrompt = lower;
  while (fillerRegex.test(cleanPrompt)) {
    cleanPrompt = cleanPrompt.replace(fillerRegex, "").trim();
  }

  const wordCount = cleanPrompt.split(/\s+/).length;
  const lineCount = normalized.split("\n").length;

  // ─── Tier 0: Trivial Conversational ─────────────────────────────────

  // Very short or greeting patterns
  if (wordCount <= 5 && GREETING_PATTERNS.test(cleanPrompt)) {
    return { tier: 0, reason: "Greeting/acknowledgment detected", confidence: 0.95 };
  }

  // Pure greeting even if longer
  if (GREETING_PATTERNS.test(cleanPrompt) && wordCount <= 8) {
    return { tier: 0, reason: "Short conversational greeting", confidence: 0.9 };
  }

  // Simple factual questions (no action verbs)
  if (wordCount <= 30 && SIMPLE_QUESTION_PATTERNS.test(cleanPrompt)) {
    // But check if it references code/files — that makes it Tier 1+
    if (!FILE_INDICATORS.test(cleanPrompt) && !CODE_INDICATORS.test(cleanPrompt)) {
      return { tier: 0, reason: "Simple factual question", confidence: 0.85 };
    }
  }

  // Very short with no action verbs
  if (wordCount <= 8) {
    const hasAction = TIER1_ACTION_VERBS.some((v) => lower.includes(v));
    const hasTier2Action = TIER2_ACTION_VERBS.some((v) => lower.includes(v));
    if (!hasAction && !hasTier2Action && !FILE_INDICATORS.test(normalized)) {
      return { tier: 0, reason: "Very short prompt with no action indicators", confidence: 0.75 };
    }
  }

  // ─── Tier 2: Complex Autonomous ─────────────────────────────────────

  // Explicit Tier 2 action verbs
  if (TIER2_ACTION_VERBS.some((v) => lower.includes(v))) {
    return { tier: 2, reason: `Complex action verb detected`, confidence: 0.9 };
  }

  // Multi-step indicators
  const multiStepHits = MULTI_STEP_INDICATORS.filter((m) => lower.includes(m)).length;
  if (multiStepHits >= 2) {
    return { tier: 2, reason: `Multiple multi-step indicators (${multiStepHits})`, confidence: 0.85 };
  }

  // Complexity markers
  const complexityHits = COMPLEXITY_MARKERS.filter((m) => lower.includes(m)).length;
  if (complexityHits >= 2) {
    return { tier: 2, reason: `Multiple complexity markers (${complexityHits})`, confidence: 0.85 };
  }

  // Long prompt with code indicators (likely complex)
  if (wordCount > 50 && (FILE_INDICATORS.test(normalized) || CODE_INDICATORS.test(normalized))) {
    return { tier: 2, reason: "Long prompt with code/file references", confidence: 0.8 };
  }

  // Multi-line prompts with structure
  if (lineCount > 5 && wordCount > 30) {
    return { tier: 2, reason: "Multi-line structured prompt", confidence: 0.75 };
  }

  // Contains actual code blocks
  if (normalized.includes("```")) {
    return { tier: 2, reason: "Contains code blocks", confidence: 0.8 };
  }

  // Long prompt (over 200 chars with action verbs)
  if (lower.length > 200 && TIER1_ACTION_VERBS.some((v) => lower.includes(v))) {
    const hasFileRef = FILE_INDICATORS.test(normalized);
    if (hasFileRef) {
      return { tier: 2, reason: "Long prompt with file references and action verbs", confidence: 0.7 };
    }
  }

  // ─── Tier 1: Lightweight Structured ─────────────────────────────────

  // Has action verbs or file references but not clearly complex
  if (TIER1_ACTION_VERBS.some((v) => lower.includes(v))) {
    return { tier: 1, reason: "Action verb detected (bounded scope)", confidence: 0.8 };
  }

  if (FILE_INDICATORS.test(normalized) || CODE_INDICATORS.test(normalized)) {
    return { tier: 1, reason: "File/code reference detected", confidence: 0.75 };
  }

  // "How to" questions with some length
  if ((lower.includes("how to") || lower.includes("how do") || lower.includes("how can")) && wordCount > 10) {
    return { tier: 1, reason: "How-to question requiring research", confidence: 0.7 };
  }

  // ─── Default: Medium prompts → Tier 1, Short → Tier 0 ──────────────

  if (wordCount > 15) {
    return { tier: 1, reason: "Medium-length prompt (default to structured)", confidence: 0.5 };
  }

  return { tier: 0, reason: "Short prompt with no clear indicators", confidence: 0.5 };
}

// ─── LLM-Assisted Classification ─────────────────────────────────────────────

/**
 * Optional small-model classification for ambiguous prompts (confidence < 0.7).
 * Only called if config.complexityDetection.useSmallModelFallback is true.
 */
export async function routePromptWithLLM(
  prompt: string,
  config: PhaseZeroConfig,
  llmProvider?: { chat: (messages: any[]) => Promise<any> },
): Promise<RouteResult> {
  // First: fast heuristic
  const heuristic = routePrompt(prompt, config);

  // If high confidence or no LLM available, use heuristic
  if (heuristic.confidence >= 0.7 || !llmProvider || !config.complexityDetection?.useSmallModelFallback) {
    return heuristic;
  }

  // LLM classification for ambiguous cases
  try {
    const classificationPrompt = `Classify this user prompt into exactly one tier:
- TIER_0: Simple greeting, acknowledgment, or trivial factual question. No tools needed.
- TIER_1: Single-concept task requiring 1-3 tool uses. Bounded scope.
- TIER_2: Complex multi-step task requiring planning, multiple tools, file operations across files, or architectural decisions.

Respond with ONLY the tier label (TIER_0, TIER_1, or TIER_2):

User prompt: "${prompt.slice(0, 500)}"`;

    const completion = await llmProvider.chat([
      { role: "system", content: "You are a prompt classifier. Respond with exactly one label." },
      { role: "user", content: classificationPrompt },
    ]);

    const response = completion.choices?.[0]?.message?.content?.trim().toUpperCase() ?? "";

    if (response.includes("TIER_0")) {
      return { tier: 0, reason: "LLM classified as conversational", confidence: 0.85 };
    }
    if (response.includes("TIER_2")) {
      return { tier: 2, reason: "LLM classified as complex/autonomous", confidence: 0.85 };
    }
    if (response.includes("TIER_1")) {
      return { tier: 1, reason: "LLM classified as structured", confidence: 0.85 };
    }
  } catch {
    // LLM classification failed, use heuristic
  }

  return heuristic;
}
