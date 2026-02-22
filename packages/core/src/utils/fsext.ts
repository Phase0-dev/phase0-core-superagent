/**
 * Filesystem Extension Utilities — Ported from Crush's internal/fsext/lookup.go (142 lines)
 *
 * Provides directory traversal utilities that walk up the directory tree
 * to find context files (CLAUDE.md, .phasezero/, etc.), respecting
 * ownership boundaries.
 */

import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

// ─── Context File Names (from config.go:39-52) ──────────────────────────────

export const CONTEXT_FILE_NAMES = [
    "CLAUDE.md",
    "AGENTS.md",
    ".cursorrules",
    ".phasezero",
    "phasezero.json",
    "crush.md",
];

// ─── Lookup: Walk up directory tree (from lookup.go:19-51) ──────────────────

/**
 * Walk up the directory tree from `startDir`, looking for files/dirs
 * matching any of the `targets`. Stops at filesystem root or home directory.
 *
 * Returns absolute paths of all found targets, ordered from deepest to shallowest.
 *
 * @example
 * ```ts
 * const found = await lookup("/home/user/project/src/components", CONTEXT_FILE_NAMES);
 * // Returns: [
 * //   "/home/user/project/src/components/.phasezero",
 * //   "/home/user/project/CLAUDE.md",
 * //   "/home/user/CLAUDE.md",
 * // ]
 * ```
 */
export async function lookup(startDir: string, targets: string[]): Promise<string[]> {
    const results: string[] = [];
    let currentDir = path.resolve(startDir);
    const homeDir = os.homedir();
    const root = path.parse(currentDir).root;

    while (currentDir !== root) {
        for (const target of targets) {
            const candidate = path.join(currentDir, target);
            try {
                await fs.access(candidate);
                results.push(candidate);
            } catch {
                // File doesn't exist at this level, continue
            }
        }

        // Stop at home directory (ownership boundary, from lookup.go:35-40)
        if (currentDir === homeDir) break;

        const parentDir = path.dirname(currentDir);
        if (parentDir === currentDir) break; // Reached root
        currentDir = parentDir;
    }

    return results;
}

// ─── Lookup Closest: Find the nearest matching file (from lookup.go:53-90) ──

/**
 * Find the closest file matching any target, walking up from startDir.
 * Returns the first match found (deepest directory wins).
 */
export async function lookupClosest(startDir: string, targets: string[]): Promise<string | undefined> {
    const results = await lookup(startDir, targets);
    return results[0];
}

// ─── Smart Join: Handle relative and absolute paths (from filepathext) ───────

/**
 * Join a path intelligently:
 * - If filePath is absolute, return it as-is
 * - If filePath is relative, join with baseDir
 *
 * From Crush's internal/filepathext/smart_join.go
 */
export function smartJoin(baseDir: string, filePath: string): string {
    if (path.isAbsolute(filePath)) return filePath;
    return path.resolve(baseDir, filePath);
}

// ─── Is Subdirectory: Check if path is within a directory ────────────────────

/**
 * Check if `filePath` is inside `dirPath` (path traversal protection).
 * Handles case-insensitive comparison on Windows.
 */
export function isSubdirectory(dirPath: string, filePath: string): boolean {
    const normalizedDir = path.resolve(dirPath).toLowerCase();
    const normalizedFile = path.resolve(filePath).toLowerCase();
    return normalizedFile.startsWith(normalizedDir + path.sep) || normalizedFile === normalizedDir;
}
