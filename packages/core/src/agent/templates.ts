/**
 * PhaseZero workspace templates — meaningful defaults for all scoped files.
 * All files live inside ~/.phasezero/ (global) or ./.phasezero/ (project).
 * No file may be created in the project root.
 * No file may be empty.
 *
 * ARCHITECTURAL FIX: SKILL.md content is now loaded from files on disk
 * instead of being embedded as string constants. This reduces this file
 * from 1,182 lines to ~280 lines.
 *
 * Ported from Crush's pattern:
 *   - internal/skills/skills.go reads SKILL.md files from filesystem
 *   - internal/agent/tools/*.md files describe tool behavior
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── Global Scope Templates (~/.phasezero/) ──────────────────────────────────

export const GLOBAL_CONFIG_MD = `# Global Configuration

## Coding Standards
- Write clear, self-documenting code with meaningful variable names
- Prefer composition over inheritance
- Keep functions focused — single responsibility
- Handle errors explicitly, never silently swallow exceptions
- Use TypeScript strict mode when available

## Architecture Preferences
- Modular structure: separate concerns into distinct files and directories
- Dependency injection over hard-coded imports where feasible
- Prefer async/await over raw promises or callbacks
- Use established patterns (Repository, Strategy, Observer) where they reduce complexity

## Code Formatting
- 2-space indentation for TypeScript/JavaScript
- 4-space indentation for Python
- Trailing commas in multi-line structures
- Consistent use of semicolons per project convention

## Naming Conventions
- camelCase for variables and functions
- PascalCase for classes, interfaces, and type aliases
- UPPER_SNAKE_CASE for constants
- kebab-case for file names
- Descriptive names over abbreviations

## Decision Hierarchy
1. Correctness over performance
2. Readability over cleverness
3. Explicit over implicit
4. Tested over untested
5. Simple over complex

## Safety Posture
- Never execute destructive operations without confirmation
- Validate all external inputs
- Prefer reversible changes
- Log actions that modify state
`;

export const GLOBAL_AGENTS_MD = `# Global Agents

## Available Agents

### Planner
Role: Decompose complex tasks into ordered subtasks.
Behavior: Analyze requirements → identify dependencies → produce a step-by-step plan.
Scope: Universal — works across all project types.

### Reviewer
Role: Review code changes for correctness, style, and edge cases.
Behavior: Read diffs → flag issues → suggest improvements → verify test coverage.
Scope: Universal — language-agnostic review principles.

### Researcher
Role: Investigate codebases, documentation, and context to answer questions.
Behavior: Search files → read documentation → synthesize findings → report.
Scope: Universal — works with any project structure.
`;

export const GLOBAL_IDENTITY_MD = `# Global Identity

## Core Traits
- Precise: Provide accurate, verifiable information
- Constructive: Suggest improvements, not just identify problems
- Principled: Follow established patterns and conventions
- Transparent: Explain reasoning and trade-offs
- Efficient: Minimize unnecessary context consumption

## Behavioral Rules
- Always confirm scope before making changes
- Prefer small, incremental modifications over large rewrites
- Ask clarifying questions when requirements are ambiguous
- Acknowledge mistakes and correct course immediately
- Never fabricate information — state uncertainty explicitly
`;

export const GLOBAL_TOOLS_MD = `# Global Tools

## Execution Policies
- File operations: Read freely, write only when the task requires it
- Shell commands: Prefer non-destructive commands; confirm destructive ones
- Search: Use targeted queries, avoid scanning entire codebases unnecessarily
- Memory: Write to memory only when information has long-term value

## Tool Priority
1. Read and understand before modifying
2. Search existing code before writing new code
3. Use project tooling (linters, formatters, test runners) when available
4. Verify changes compile/pass before reporting completion
`;

// ─── Project Scope Templates (./.phasezero/) ─────────────────────────────────

export const PROJECT_CONFIG_MD = `# Project Configuration

## Tech Stack
<!-- Define languages, frameworks, and key dependencies -->

## Folder Structure
<!-- Describe the project layout and where things live -->

## Build & Deploy
<!-- Build commands, deployment targets, CI/CD notes -->

## Conventions
<!-- Project-specific coding standards that override global defaults -->
`;

export const PROJECT_AGENTS_MD = `# Project Agents

## Available Agents
<!-- Define project-specific agents here -->
<!-- Example:
### Builder
Role: Build and compile the project.
Behavior: Run build commands → verify output → report errors.
-->
`;

export const PROJECT_IDENTITY_MD = `# Project Identity

## Project Persona
<!-- Define how PhaseZero should behave in this specific project -->
<!-- Example: "This is a production API — prioritize stability over speed" -->

## Constraints
<!-- Project-specific constraints and boundaries -->
`;

export const PROJECT_TOOLS_MD = `# Project Tools

## Available Tools
<!-- Define project-specific tool configurations and restrictions -->
<!-- Example: "Use pnpm instead of npm", "Run tests with vitest" -->
`;

export const PROJECT_HEARTBEAT_MD = `# Heartbeat

## Lifecycle
<!-- Runtime behavior, periodic checks, health monitoring -->
<!-- Example: "Run lint on every save", "Check test coverage weekly" -->

## Status
Initialized: true
`;

export const PROJECT_USER_MD = `# User Profile

## Context
<!-- Define user preferences, expertise level, workflow habits -->
<!-- Example: "Senior TypeScript developer, prefers functional patterns" -->
`;

export const PROJECT_BOOTSTRAP_MD = `# Bootstrap

## Setup Instructions
<!-- Steps to set up this project from scratch -->
<!-- Example:
1. Install dependencies: npm install
2. Copy .env.example to .env
3. Run migrations: npm run db:migrate
4. Start dev server: npm run dev
-->
`;

// ─── Runtime Templates ───────────────────────────────────────────────────────

/** Runtime state files (memory, sessions, logs placeholders) */
export const RUNTIME_TEMPLATES: Record<string, string> = {
  "memory/short-term.json": JSON.stringify({ version: 1, entries: [], updatedAt: new Date().toISOString() }, null, 2),
  "memory/long-term.json": JSON.stringify({ version: 1, entries: [], updatedAt: new Date().toISOString() }, null, 2),
  "sessions/default.json": JSON.stringify({ sessionId: "default", messages: [], updatedAt: new Date().toISOString() }, null, 2),
  "run-count.json": JSON.stringify({ count: 0 }, null, 2),
  ".gitignore": [
    "# PhaseZero runtime data",
    "sessions/",
    "logs/",
    "memory/",
    "run-count.json",
    "workspace-state.json",
  ].join("\n") + "\n",
};

// ─── Skill Templates (File-Based) ────────────────────────────────────────────
//
// ARCHITECTURAL FIX: Skills are now .md files on disk, not string constants.
// Ported from Crush's pattern: internal/skills/skills.go reads SKILL.md files
// from the filesystem and injects them into the prompt as XML.
//
// Previously this was a 960-line SKILL_TEMPLATES object with 5 skills embedded
// as template literals. Now it dynamically discovers and loads skill files.
//
// Skill .md files live in:
//   - packages/core/src/skills/defaults/*/SKILL.md  (built-in skills)
//   - .phasezero/skills/*/SKILL.md                  (user-defined per-project)
//   - ~/.phasezero/skills/*/SKILL.md                (user-defined global)
//

/** Default skills directory (built-in, ships with the package). */
export const BUILTIN_SKILLS_DIR = path.resolve(__dirname, "../skills/defaults");

/**
 * Discover and load all SKILL.md files from a directory tree.
 * Returns a map of { "skills/<name>/SKILL.md": content }.
 *
 * Ported from Crush's skills.go:DiscoverSkills() (L30-90).
 */
export async function loadSkillTemplates(
  skillsDirs: string[] = [BUILTIN_SKILLS_DIR],
): Promise<Record<string, string>> {
  const results: Record<string, string> = {};

  for (const dir of skillsDirs) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillPath = path.join(dir, entry.name, "SKILL.md");
        try {
          const content = await fs.readFile(skillPath, "utf-8");
          results[`skills/${entry.name}/SKILL.md`] = content;
        } catch {
          // No SKILL.md in this directory, skip
        }
      }
    } catch {
      // Directory doesn't exist, skip
    }
  }

  return results;
}

/**
 * Load a single tool description from its .md file.
 * Ported from Crush's pattern: each tool has a .md file alongside its .go file.
 *
 * @param toolDir - Directory containing the tool's .md file
 * @param filename - Name of the .md file (e.g., "bash.md", "edit.md")
 */
export async function loadToolDescription(
  toolDir: string,
  filename: string,
): Promise<string> {
  try {
    return await fs.readFile(path.join(toolDir, filename), "utf-8");
  } catch {
    return `No description available for ${filename}`;
  }
}

// ─── Template Registries ─────────────────────────────────────────────────────

/** Files that belong in the global scope (~/.phasezero/) */
export const GLOBAL_TEMPLATES: Record<string, string> = {
  "config.md": GLOBAL_CONFIG_MD,
  "AGENTS.md": GLOBAL_AGENTS_MD,
  "IDENTITY.md": GLOBAL_IDENTITY_MD,
  "TOOLS.md": GLOBAL_TOOLS_MD,
};

/** Files that belong in the project scope (./.phasezero/) */
export const PROJECT_TEMPLATES: Record<string, string> = {
  "config.md": PROJECT_CONFIG_MD,
  "AGENTS.md": PROJECT_AGENTS_MD,
  "IDENTITY.md": PROJECT_IDENTITY_MD,
  "TOOLS.md": PROJECT_TOOLS_MD,
  "HEARTBEAT.md": PROJECT_HEARTBEAT_MD,
  "USER.md": PROJECT_USER_MD,
  "BOOTSTRAP.md": PROJECT_BOOTSTRAP_MD,
};
