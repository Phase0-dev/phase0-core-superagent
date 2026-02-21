/**
 * Prompt Classification: Determine if a prompt requires full agentic execution
 * or can be handled with a lightweight conversational response.
 * 
 * OpenClaw-style routing: conversational vs agentic paths.
 */

export type PromptComplexity = "conversational" | "agentic";

/**
 * Heuristic-based prompt classification (fast, no LLM call needed).
 * 
 * Conversational indicators:
 * - Short length (< 50 chars)
 * - No action verbs (build, refactor, generate, create, etc.)
 * - No file/project references
 * - Simple greetings/questions
 * 
 * Agentic indicators:
 * - Contains task verbs
 * - Mentions files, directories, or project structure
 * - Requires reasoning steps
 * - Contains code-related keywords
 */
export function classifyPrompt(prompt: string): PromptComplexity {
  const normalized = prompt.toLowerCase().trim();
  const length = normalized.length;

  // Very short prompts are likely conversational
  if (length < 20) {
    // Check for common greetings
    const greetings = ["hello", "hi", "hey", "thanks", "thank you", "bye", "goodbye"];
    if (greetings.some(g => normalized.startsWith(g) || normalized === g)) {
      return "conversational";
    }
  }

  // Short prompts without action verbs are conversational
  if (length < 50) {
    const actionVerbs = [
      "build", "create", "generate", "refactor", "implement", "write", "add",
      "remove", "delete", "update", "modify", "change", "fix", "debug",
      "analyze", "research", "find", "search", "run", "execute", "test",
      "install", "setup", "configure", "deploy", "optimize", "improve"
    ];
    
    const hasActionVerb = actionVerbs.some(verb => normalized.includes(verb));
    if (!hasActionVerb) {
      return "conversational";
    }
  }

  // File/project structure indicators → agentic
  const fileIndicators = [
    "file", "directory", "folder", "path", "project", "code", "function",
    "class", "module", "package", "import", "export", "component",
    "src/", "./", "../", ".ts", ".js", ".json", ".md"
  ];
  
  if (fileIndicators.some(indicator => normalized.includes(indicator))) {
    return "agentic";
  }

  // Code-related keywords → agentic
  const codeKeywords = [
    "refactor", "implement", "function", "class", "interface", "type",
    "api", "endpoint", "database", "schema", "migration", "test",
    "unit test", "integration", "deploy", "ci/cd", "docker", "kubernetes"
  ];
  
  if (codeKeywords.some(keyword => normalized.includes(keyword))) {
    return "agentic";
  }

  // Question words with action verbs → agentic
  if (normalized.includes("how to") || normalized.includes("how do")) {
    return "agentic";
  }

  // Default: if uncertain and longer, assume agentic
  // If short and simple, assume conversational
  return length < 100 ? "conversational" : "agentic";
}

/**
 * Enhanced classification with optional LLM fallback for uncertain cases.
 * Currently uses heuristics only, but can be extended with LLM classification.
 */
export async function classifyPromptWithLLM(
  prompt: string,
  llmProvider?: { chat: (messages: any[]) => Promise<any> }
): Promise<PromptComplexity> {
  // First pass: heuristic classification
  const heuristic = classifyPrompt(prompt);
  
  // If heuristic is confident (very short or clear indicators), use it
  const normalized = prompt.toLowerCase().trim();
  if (normalized.length < 30 || normalized.length > 200) {
    return heuristic;
  }

  // For medium-length prompts, we could use LLM classification here
  // For now, trust the heuristic
  return heuristic;
}
