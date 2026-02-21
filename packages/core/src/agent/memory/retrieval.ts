/**
 * Retrieval-based file selection for dynamic context engineering.
 *
 * Retrieves top-k relevant files from the codebase based on prompt query.
 * Uses keyword overlap scoring (no embedding dependency). Embedding-based
 * retrieval can be plugged in via EmbeddingProvider interface later.
 */

import fs from "node:fs/promises";
import path from "node:path";

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".json", ".md", ".py", ".go", ".rs", ".java", ".css", ".html"];
const IGNORE_DIRS = ["node_modules", "dist", ".git", "coverage", ".next", "build", "__pycache__", ".venv", "venv"];

export interface RetrievedChunk {
  filePath: string;
  content: string;
  score: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s.-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/** BM25-style term frequency: log(1 + tf) for diminishing returns. */
function tfScore(tf: number): number {
  return tf > 0 ? Math.log(1 + tf) : 0;
}

function scoreOverlap(queryTokens: string[], fileContent: string, filePath: string): number {
  const contentTokens = tokenize(fileContent);
  const pathTokens = tokenize(filePath);
  const pathLower = filePath.toLowerCase();

  let score = 0;
  const seenTerms = new Set<string>();

  for (const t of queryTokens) {
    if (seenTerms.has(t)) continue;
    seenTerms.add(t);

    const inPath = pathLower.includes(t);
    const contentMatches = contentTokens.filter((c) => c === t || c.includes(t) || t.includes(c)).length;
    const pathMatches = pathTokens.filter((p) => p.includes(t) || t.includes(p)).length;

    if (inPath) score += 4;
    if (pathMatches > 0) score += 2 * tfScore(pathMatches);
    if (contentMatches > 0) {
      score += tfScore(contentMatches) * 1.5;
    }
  }

  // Exact path hint boost
  const queryPathHints = queryTokens.filter((t) => t.includes("/") || /\.(ts|js|tsx|jsx|json|md|py)$/i.test(t));
  for (const hint of queryPathHints) {
    if (pathLower.includes(hint.toLowerCase())) score += 5;
  }

  return score;
}

async function collectSourceFiles(dir: string, baseDir: string): Promise<string[]> {
  const files: string[] = [];
  let entries: { name: string; isDirectory: () => boolean }[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }

  for (const e of entries) {
    const fullPath = path.join(dir, e.name);
    const rel = path.relative(baseDir, fullPath);

    if (e.isDirectory()) {
      if (IGNORE_DIRS.includes(e.name) || rel.startsWith(".")) continue;
      files.push(...(await collectSourceFiles(fullPath, baseDir)));
    } else {
      const ext = path.extname(e.name).toLowerCase();
      if (SOURCE_EXTENSIONS.includes(ext)) {
        files.push(fullPath);
      }
    }
  }
  return files;
}

export interface RetrieveRelevantFilesOptions {
  projectRoot: string;
  query: string;
  topK?: number;
  charBudget?: number;
  /** Existing working set paths to boost in ranking */
  activePaths?: string[];
}

/**
 * Retrieve top-k relevant files from the codebase based on query.
 * Returns ranked chunks with content, respecting char budget.
 */
export async function retrieveRelevantFiles(
  options: RetrieveRelevantFilesOptions
): Promise<RetrievedChunk[]> {
  const {
    projectRoot,
    query,
    topK = 10,
    charBudget = 50_000,
    activePaths = [],
  } = options;

  const resolvedRoot = path.resolve(projectRoot);
  const queryTokens = tokenize(query);

  const files = await collectSourceFiles(resolvedRoot, resolvedRoot);
  const scored: Array<{ path: string; score: number }> = [];

  for (const filePath of files) {
    let content: string;
    try {
      content = await fs.readFile(filePath, "utf-8");
    } catch {
      continue;
    }

    let score = scoreOverlap(queryTokens, content, path.relative(resolvedRoot, filePath));

    if (activePaths.length) {
      const rel = path.relative(resolvedRoot, filePath);
      if (activePaths.some((p) => rel.includes(p) || p.includes(rel))) {
        score += 5;
      }
    }

    if (score > 0) scored.push({ path: filePath, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const chunks: RetrievedChunk[] = [];
  let remaining = charBudget;

  for (let i = 0; i < Math.min(topK, scored.length) && remaining > 0; i++) {
    const { path: filePath, score } = scored[i];
    let content: string;
    try {
      content = await fs.readFile(filePath, "utf-8");
    } catch {
      continue;
    }

    const rel = path.relative(resolvedRoot, filePath);
    const header = `### ${rel}\n`;
    const maxContent = Math.min(remaining - header.length, content.length);
    const trimmed = maxContent < content.length
      ? content.slice(0, maxContent) + "\n[... truncated ...]"
      : content;

    chunks.push({
      filePath: rel,
      content: header + trimmed,
      score,
    });
    remaining -= (header + trimmed).length;
  }

  return chunks;
}
