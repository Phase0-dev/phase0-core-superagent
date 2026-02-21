/**
 * PhaseZero workspace templates — meaningful defaults for all scoped files.
 * All files live inside ~/.phasezero/ (global) or ./.phasezero/ (project).
 * No file may be created in the project root.
 * No file may be empty.
 */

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

// ─── Runtime & Skill Templates ───────────────────────────────────────────────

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

/** Core skills from OpenClaw */
export const SKILL_TEMPLATES: Record<string, string> = {
    "skills/merge-pr/SKILL.md": `---
name: merge-pr
description: Script-first deterministic squash merge with strict required-check gating, head-SHA pinning, and reliable attribution/commenting.
---

# Merge PR

## Overview

Merge a prepared PR only after deterministic validation.

## Inputs

- Ask for PR number or URL.
- If missing, use \`.local/prep.env\` from the PR worktree.

## Safety

- Never use \`gh pr merge --auto\` in this flow.
- Never run \`git push\` directly.
- Require \`--match-head-commit\` during merge.
- Wrapper commands are cwd-agnostic; you can run them from repo root or inside the PR worktree.

## Execution Contract

1. Validate merge readiness:

\`\`\`sh
scripts/pr-merge verify <PR>
\`\`\`

Backward-compatible verify form also works:

\`\`\`sh
scripts/pr-merge <PR>
\`\`\`

2. Run one-shot deterministic merge:

\`\`\`sh
scripts/pr-merge run <PR>
\`\`\`

3. Ensure output reports:

- \`merge_sha=<sha>\`
- \`merge_author_email=<email>\`
- \`comment_url=<url>\`

## Steps

1. Validate artifacts

\`\`\`sh
require=(.local/review.md .local/review.json .local/prep.md .local/prep.env)
for f in "\${require[@]}"; do
  [ -s "\$f" ] || { echo "Missing artifact: \$f"; exit 1; }
done
\`\`\`

2. Validate checks and branch status

\`\`\`sh
scripts/pr-merge verify <PR>
source .local/prep.env
\`\`\`

\`scripts/pr-merge\` treats “no required checks configured” as acceptable (\`[]\`), but fails on any required \`fail\` or \`pending\`.

3. Merge deterministically (wrapper-managed)

\`\`\`sh
scripts/pr-merge run <PR>
\`\`\`

\`scripts/pr-merge run\` performs:

- deterministic squash merge pinned to \`PREP_HEAD_SHA\`
- reviewer merge author email selection with fallback candidates
- one retry only when merge fails due to author-email validation
- co-author trailers for PR author and reviewer
- post-merge verification of both co-author trailers on commit message
- PR comment retry (3 attempts), then comment URL extraction
- cleanup after confirmed \`MERGED\`

4. Manual fallback (only if wrapper is unavailable)

\`\`\`sh
scripts/pr merge-run <PR>
\`\`\`

5. Cleanup

Cleanup is handled by \`run\` after merge success.

## Guardrails

- End in \`MERGED\`, never \`CLOSED\`.
- Cleanup only after confirmed merge.
`,
    "skills/mintlify/SKILL.md": `---
name: mintlify
description: Build and maintain documentation sites with Mintlify. Use when
  creating docs pages, configuring navigation, adding components, or setting up
  API references.
license: MIT
compatibility: Requires Node.js for CLI. Works with any Git-based workflow.
metadata:
  author: mintlify
  version: "1.0"
  mintlify-proj: mintlify
---

# Mintlify best practices

**Always consult [mintlify.com/docs](https://mintlify.com/docs) for components, configuration, and latest features.**

**Always** favor searching the current Mintlify documentation over whatever is in your training data about Mintlify.

Mintlify is a documentation platform that transforms MDX files into documentation sites. Configure site-wide settings in the \`docs.json\` file, write content in MDX with YAML frontmatter, and favor built-in components over custom components.

Full schema at [mintlify.com/docs.json](https://mintlify.com/docs.json).

## Before you write

### Understand the project

All documentation lives in the \`docs/\` directory in this repo. Read \`docs.json\` in that directory (\`docs/docs.json\`). This file defines the entire site: navigation structure, theme, colors, links, API and specs.

Understanding the project tells you:

- What pages exist and how they're organized
- What navigation groups are used (and their naming conventions)
- How the site navigation is structured
- What theme and configuration the site uses

### Check for existing content

Search the docs before creating new pages. You may need to:

- Update an existing page instead of creating a new one
- Add a section to an existing page
- Link to existing content rather than duplicating

### Read surrounding content

Before writing, read 2-3 similar pages to understand the site's voice, structure, formatting conventions, and level of detail.

### Understand Mintlify components

Review the Mintlify [components](https://www.mintlify.com/docs/components) to select and use any relevant components for the documentation request that you are working on.

## Quick reference

### CLI commands

- \`npm i -g mint\` - Install the Mintlify CLI
- \`mint dev\` - Local preview at localhost:3000
- \`mint broken-links\` - Check internal links
- \`mint a11y\` - Check for accessibility issues in content
- \`mint rename\` - Rename/move files and update references
- \`mint validate\` - Validate documentation builds

### Required files

- \`docs.json\` - Site configuration (navigation, theme, integrations, etc.). See [global settings](https://mintlify.com/docs/settings/global) for all options.
- \`*.mdx\` files - Documentation pages with YAML frontmatter

### Example file structure

\`\`\`
project/
├── docs.json           # Site configuration
├── introduction.mdx
├── quickstart.mdx
├── guides/
│   └── example.mdx
├── openapi.yml         # API specification
├── images/             # Static assets
│   └── example.png
└── snippets/           # Reusable components
    └── component.jsx
\`\`\`

## Page frontmatter

Every page requires \`title\` in its frontmatter. Include \`description\` for SEO and navigation.

\`\`\`yaml theme={null}
---
title: "Clear, descriptive title"
description: "Concise summary for SEO and navigation."
---
\`\`\`

Optional frontmatter fields:

- \`sidebarTitle\`: Short title for sidebar navigation.
- \`icon\`: Lucide or Font Awesome icon name, URL, or file path.
- \`tag\`: Label next to the page title in the sidebar (for example, "NEW").
- \`mode\`: Page layout mode (\`default\`, \`wide\`, \`custom\`).
- \`keywords\`: Array of terms related to the page content for local search and SEO.
- Any custom YAML fields for use with personalization or conditional content.

## File conventions

- Match existing naming patterns in the directory
- If there are no existing files or inconsistent file naming patterns, use kebab-case: \`getting-started.mdx\`, \`api-reference.mdx\`
- Use root-relative paths without file extensions for internal links: \`/getting-started/quickstart\`
- Do not use relative paths (\`../\`) or absolute URLs for internal pages
- When you create a new page, add it to \`docs.json\` navigation or it won't appear in the sidebar

## Organize content

When a user asks about anything related to site-wide configurations, start by understanding the [global settings](https://www.mintlify.com/docs/organize/settings). See if a setting in the \`docs.json\` file can be updated to achieve what the user wants.

### Navigation

The \`navigation\` property in \`docs.json\` controls site structure. Choose one primary pattern at the root level, then nest others within it.

**Choose your primary pattern:**

| Pattern       | When to use                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------- |
| **Groups**    | Default. Single audience, straightforward hierarchy                                            |
| **Tabs**      | Distinct sections with different audiences (Guides vs API Reference) or content types          |
| **Anchors**   | Want persistent section links at sidebar top. Good for separating docs from external resources |
| **Dropdowns** | Multiple doc sections users switch between, but not distinct enough for tabs                   |
| **Products**  | Multi-product company with separate documentation per product                                  |
| **Versions**  | Maintaining docs for multiple API/product versions simultaneously                              |
| **Languages** | Localized content                                                                              |

**Within your primary pattern:**

- **Groups** - Organize related pages. Can nest groups within groups, but keep hierarchy shallow
- **Menus** - Add dropdown navigation within tabs for quick jumps to specific pages
- **\`expanded: false\`** - Collapse nested groups by default. Use for reference sections users browse selectively
- **\`openapi\`** - Auto-generate pages from OpenAPI spec. Add at group/tab level to inherit

**Common combinations:**

- Tabs containing groups (most common for docs with API reference)
- Products containing tabs (multi-product SaaS)
- Versions containing tabs (versioned API docs)
- Anchors containing groups (simple docs with external resource links)

### Links and paths

- **Internal links:** Root-relative, no extension: \`/getting-started/quickstart\`
- **Images:** Store in \`/images\`, reference as \`/images/example.png\`
- **External links:** Use full URLs, they open in new tabs automatically

## Customize docs sites

**What to customize where:**

- **Brand colors, fonts, logo** → \`docs.json\`. See [global settings](https://mintlify.com/docs/settings/global)
- **Component styling, layout tweaks** → \`custom.css\` at project root
- **Dark mode** → Enabled by default. Only disable with \`"appearance": "light"\` in \`docs.json\` if brand requires it

Start with \`docs.json\`. Only add \`custom.css\` when you need styling that config doesn't support.

## Write content

### Components

The [components overview](https://mintlify.com/docs/components) organizes all components by purpose: structure content, draw attention, show/hide content, document APIs, link to pages, and add visual context. Start there to find the right component.

**Common decision points:**

| Need                       | Use                     |
| -------------------------- | ----------------------- |
| Hide optional details      | \`<Accordion>\`           |
| Long code examples         | \`<Expandable>\`          |
| User chooses one option    | \`<Tabs>\`                |
| Linked navigation cards    | \`<Card>\` in \`<Columns>\` |
| Sequential instructions    | \`<Steps>\`               |
| Code in multiple languages | \`<CodeGroup>\`           |
| API parameters             | \`<ParamField>\`          |
| API response fields        | \`<ResponseField>\`       |

**Callouts by severity:**

- \`<Note>\` - Supplementary info, safe to skip
- \`<Info>\` - Helpful context such as permissions
- \`<Tip>\` - Recommendations or best practices
- \`<Warning>\` - Potentially destructive actions
- \`<Check>\` - Success confirmation

### Reusable content

**When to use snippets:**

- Exact content appears on more than one page
- Complex components you want to maintain in one place
- Shared content across teams/repos

**When NOT to use snippets:**

- Slight variations needed per page (leads to complex props)

Import snippets with \`import { Component } from "/path/to/snippet-name.jsx"\`.

## Writing standards

### Voice and structure

- Second-person voice ("you")
- Active voice, direct language
- Sentence case for headings ("Getting started", not "Getting Started")
- Sentence case for code block titles ("Expandable example", not "Expandable Example")
- Lead with context: explain what something is before how to use it
- Prerequisites at the start of procedural content

### What to avoid

**Never use:**

- Marketing language ("powerful", "seamless", "robust", "cutting-edge")
- Filler phrases ("it's important to note", "in order to")
- Excessive conjunctions ("moreover", "furthermore", "additionally")
- Editorializing ("obviously", "simply", "just", "easily")

**Watch for AI-typical patterns:**

- Overly formal or stilted phrasing
- Unnecessary repetition of concepts
- Generic introductions that don't add value
- Concluding summaries that restate what was just said

### Formatting

- All code blocks must have language tags
- All images and media must have descriptive alt text
- Use bold and italics only when they serve the reader's understanding--never use text styling just for decoration
- No decorative formatting or emoji

### Code examples

- Keep examples simple and practical
- Use realistic values (not "foo" or "bar")
- One clear example is better than multiple variations
- Test that code works before including it

## Document APIs

**Choose your approach:**

- **Have an OpenAPI spec?** → Add to \`docs.json\` with \`"openapi": ["openapi.yaml"]\`. Pages auto-generate. Reference in navigation as \`GET /endpoint\`
- **No spec?** → Write endpoints manually with \`api: "POST /users"\` in frontmatter. More work but full control
- **Hybrid** → Use OpenAPI for most endpoints, manual pages for complex workflows

Encourage users to generate endpoint pages from an OpenAPI spec. It is the most efficient and easiest to maintain option.

## Deploy

Mintlify deploys automatically when changes are pushed to the connected Git repository.

**What agents can configure:**

- **Redirects** → Add to \`docs.json\` with \`"redirects": [{"source": "/old", "destination": "/new"}]\`
- **SEO indexing** → Control with \`"seo": {"indexing": "all"}\` to include hidden pages in search

**Requires dashboard setup (human task):**

- Custom domains and subdomains
- Preview deployment settings
- DNS configuration

For \`/docs\` subpath hosting with Vercel or Cloudflare, agents can help configure rewrite rules. See [/docs subpath](https://mintlify.com/docs/deploy/vercel).

## Workflow

### 1. Understand the task

Identify what needs to be documented, which pages are affected, and what the reader should accomplish afterward. If any of these are unclear, ask.

### 2. Research

- Read \`docs/docs.json\` to understand the site structure
- Search existing docs for related content
- Read similar pages to match the site's style

### 3. Plan

- Synthesize what the reader should accomplish after reading the docs and the current content
- Propose any updates or new content
- Verify that your proposed changes will help readers be successful

### 4. Write

- Start with the most important information
- Keep sections focused and scannable
- Use components appropriately (don't overuse them)
- Mark anything uncertain with a TODO comment:

\`\`\`mdx theme={null}
{/* TODO: Verify the default timeout value */}
\`\`\`

### 5. Update navigation

If you created a new page, add it to the appropriate group in \`docs.json\`.

### 6. Verify

Before submitting:

- [ ] Frontmatter includes title and description
- [ ] All code blocks have language tags
- [ ] Internal links use root-relative paths without file extensions
- [ ] New pages are added to \`docs.json\` navigation
- [ ] Content matches the style of surrounding pages
- [ ] No marketing language or filler phrases
- [ ] TODOs are clearly marked for anything uncertain
- [ ] Run \`mint broken-links\` to check links
- [ ] Run \`mint validate\` to find any errors

## Edge cases

### Migrations

If a user asks about migrating to Mintlify, ask if they are using ReadMe or Docusaurus. If they are, use the [@mintlify/scraping](https://www.npmjs.com/package/@mintlify/scraping) CLI to migrate content. If they are using a different platform to host their documentation, help them manually convert their content to MDX pages using Mintlify components.

### Hidden pages

Any page that is not included in the \`docs.json\` navigation is hidden. Use hidden pages for content that should be accessible by URL or indexed for the assistant or search, but not discoverable through the sidebar navigation.

### Exclude pages

The \`.mintignore\` file is used to exclude files from a documentation repository from being processed.

## Common gotchas

1. **Component imports** - JSX components need explicit import, MDX components don't
2. **Frontmatter required** - Every MDX file needs \`title\` at minimum
3. **Code block language** - Always specify language identifier
4. **Never use \`mint.json\`** - \`mint.json\` is deprecated. Only ever use \`docs.json\`

## Resources

- [Documentation](https://mintlify.com/docs)
- [Configuration schema](https://mintlify.com/docs.json)
- [Feature requests](https://github.com/orgs/mintlify/discussions/categories/feature-requests)
- [Bugs and feedback](https://github.com/orgs/mintlify/discussions/categories/bugs-feedback)
`,
    "skills/prepare-pr/SKILL.md": `---
name: prepare-pr
description: Script-first PR preparation with structured findings resolution, deterministic push safety, and explicit gate execution.
---

# Prepare PR

## Overview

Prepare the PR head branch for merge after \`/review-pr\`.

## Inputs

- Ask for PR number or URL.
- If missing, use \`.local/pr-meta.env\` if present in the PR worktree.

## Safety

- Never push to \`main\`.
- Only push to PR head with explicit \`--force-with-lease\` against known head SHA.
- Do not run \`git clean -fdx\`.
- Wrappers are cwd-agnostic; run from repo root or PR worktree.

## Execution Contract

1. Run setup:

\`\`\`sh
scripts/pr-prepare init <PR>
\`\`\`

2. Resolve findings from structured review:

- \`.local/review.json\` is mandatory.
- Resolve all \`BLOCKER\` and \`IMPORTANT\` items.

3. Commit scoped changes with concise subjects (no PR number/thanks; those belong on the final merge/squash commit).

4. Run gates via wrapper.

5. Push via wrapper (includes pre-push remote verification, one automatic lease-retry path, and post-push API propagation retry).

Optional one-shot path:

\`\`\`sh
scripts/pr-prepare run <PR>
\`\`\`

## Steps

1. Setup and artifacts

\`\`\`sh
scripts/pr-prepare init <PR>

ls -la .local/review.md .local/review.json .local/pr-meta.env .local/prep-context.env
jq . .local/review.json >/dev/null
\`\`\`

2. Resolve required findings

List required items:

\`\`\`sh
jq -r '.findings[] | select(.severity=="BLOCKER" or .severity=="IMPORTANT") | "- [\\(.severity)] \\(.id): \\(.title) => \\(.fix)"' .local/review.json
\`\`\`

Fix all required findings. Keep scope tight.

3. Update changelog/docs (changelog is mandatory in this workflow)

\`\`\`sh
jq -r '.changelog' .local/review.json
jq -r '.docs' .local/review.json
\`\`\`

4. Commit scoped changes

Use concise, action-oriented subject lines without PR numbers/thanks. The final merge/squash commit is the only place we include PR numbers and contributor thanks.

Use explicit file list:

\`\`\`sh
scripts/committer "fix: <summary>" <file1> <file2> ...
\`\`\`

5. Run gates

\`\`\`sh
scripts/pr-prepare gates <PR>
\`\`\`

6. Push safely to PR head

\`\`\`sh
scripts/pr-prepare push <PR>
\`\`\`

This push step includes:

- robust fork remote resolution from owner/name,
- pre-push remote SHA verification,
- one automatic rebase + gate rerun + retry if lease push fails,
- post-push PR-head propagation retry,
- idempotent behavior when local prep HEAD is already on the PR head,
- post-push SHA verification and \`.local/prep.env\` generation.

7. Verify handoff artifacts

\`\`\`sh
ls -la .local/prep.md .local/prep.env
\`\`\`

8. Output

- Summarize resolved findings and gate results.
- Print exactly: \`PR is ready for /merge-pr\`.

## Guardrails

- Do not run \`gh pr merge\` in this skill.
- Do not delete worktree.
`,
    "skills/review-pr/SKILL.md": `---
name: review-pr
description: Script-first review-only GitHub pull request analysis. Use for deterministic PR review with structured findings handoff to /prepare-pr.
---

# Review PR

## Overview

Perform a read-only review and produce both human and machine-readable outputs.

## Inputs

- Ask for PR number or URL.
- If missing, always ask.

## Safety

- Never push, merge, or modify code intended to keep.
- Work only in \`.worktrees/pr-<PR>\`.
- Wrapper commands are cwd-agnostic; you can run them from repo root or inside the PR worktree.

## Execution Contract

1. Run wrapper setup:

\`\`\`sh
scripts/pr-review <PR>
\`\`\`

2. Use explicit branch mode switches:

- Main baseline mode: \`scripts/pr review-checkout-main <PR>\`
- PR-head mode: \`scripts/pr review-checkout-pr <PR>\`

3. Before writing review outputs, run branch guard:

\`\`\`sh
scripts/pr review-guard <PR>
\`\`\`

4. Write both outputs:

- \`.local/review.md\` with sections A through J.
- \`.local/review.json\` with structured findings.

5. Validate artifacts semantically:

\`\`\`sh
scripts/pr review-validate-artifacts <PR>
\`\`\`

## Steps

1. Setup and metadata

\`\`\`sh
scripts/pr-review <PR>
ls -la .local/pr-meta.json .local/pr-meta.env .local/review-context.env .local/review-mode.env
\`\`\`

2. Existing implementation check on main

\`\`\`sh
scripts/pr review-checkout-main <PR>
rg -n "<keyword>" -S src extensions apps || true
git log --oneline --all --grep "<keyword>" | head -20
\`\`\`

3. Claim PR

\`\`\`sh
gh_user=\$(gh api user --jq .login)
gh pr edit <PR> --add-assignee "\$gh_user" || echo "Could not assign reviewer, continuing"
\`\`\`

4. Read PR description and diff

\`\`\`sh
scripts/pr review-checkout-pr <PR>
gh pr diff <PR>

source .local/review-context.env
git diff "\$MERGE_BASE"..pr-<PR>
git diff "\$MERGE_BASE"..pr-<PR>
\`\`\`

5. Optional local tests

Use the wrapper for target validation and executed-test verification:

\`\`\`sh
scripts/pr review-tests <PR> <test-file> [<test-file> ...]
\`\`\`

6. Initialize review artifact templates

\`\`\`sh
scripts/pr review-artifacts-init <PR>
\`\`\`

7. Produce review outputs

- Fill \`.local/review.md\` sections A through J.
- Fill \`.local/review.json\`.

Minimum JSON shape:

\`\`\`json
{
  "recommendation": "READY FOR /prepare-pr",
  "findings": [
    {
      "id": "F1",
      "severity": "IMPORTANT",
      "title": "...",
      "area": "path/or/component",
      "fix": "Actionable fix"
    }
  ],
  "tests": {
    "ran": [],
    "gaps": [],
    "result": "pass"
  },
  "docs": "up_to_date|missing|not_applicable",
  "changelog": "required"
}
\`\`\`

8. Guard + validate before final output

\`\`\`sh
scripts/pr review-guard <PR>
scripts/pr review-validate-artifacts <PR>
\`\`\`

## Guardrails

- Keep review read-only.
- Do not delete worktree.
- Use merge-base scoped diff for local context to avoid stale branch drift.
`,
    "skills/PR_WORKFLOW.md": `# PR Workflow for Maintainers

Please read this in full and do not skip sections.
This is the single source of truth for the maintainer PR workflow.

## Triage order

Process PRs **oldest to newest**. Older PRs are more likely to have merge conflicts and stale dependencies; resolving them first keeps the queue healthy and avoids snowballing rebase pain.

## Working rule

Skills execute workflow. Maintainers provide judgment.
Always pause between skills to evaluate technical direction, not just command success.

These three skills must be used in order:

1. \`review-pr\` — review only, produce findings
2. \`prepare-pr\` — rebase, fix, gate, push to PR head branch
3. \`merge-pr\` — squash-merge, verify MERGED state, clean up

They are necessary, but not sufficient. Maintainers must steer between steps and understand the code before moving forward.

Treat PRs as reports first, code second.
If submitted code is low quality, ignore it and implement the best solution for the problem.

Do not continue if you cannot verify the problem is real or test the fix.

## Script-first contract

Skill runs should invoke these wrappers automatically. You only need to run them manually when debugging or doing an explicit script-only run:

- \`scripts/pr-review <PR>\`
- \`scripts/pr review-checkout-main <PR>\` or \`scripts/pr review-checkout-pr <PR>\` while reviewing
- \`scripts/pr review-guard <PR>\` before writing review outputs
- \`scripts/pr review-validate-artifacts <PR>\` after writing outputs
- \`scripts/pr-prepare init <PR>\`
- \`scripts/pr-prepare validate-commit <PR>\`
- \`scripts/pr-prepare gates <PR>\`
- \`scripts/pr-prepare push <PR>\`
- Optional one-shot prepare: \`scripts/pr-prepare run <PR>\`
- \`scripts/pr-merge <PR>\` (verify-only; short form remains backward compatible)
- \`scripts/pr-merge verify <PR>\` (verify-only)
- Optional one-shot merge: \`scripts/pr-merge run <PR>\`

These wrappers run shared preflight checks and generate deterministic artifacts. They are designed to work from repo root or PR worktree cwd.

## Required artifacts

- \`.local/pr-meta.json\` and \`.local/pr-meta.env\` from review init.
- \`.local/review.md\` and \`.local/review.json\` from review output.
- \`.local/prep-context.env\` and \`.local/prep.md\` from prepare.
- \`.local/prep.env\` from prepare completion.

## Structured review handoff

\`review-pr\` must write \`.local/review.json\`.
In normal skill runs this is handled automatically. Use \`scripts/pr review-artifacts-init <PR>\` and \`scripts/pr review-tests <PR> ...\` manually only for debugging or explicit script-only runs.

Minimum schema:

\`\`\`json
{
  "recommendation": "READY FOR /prepare-pr",
  "findings": [
    {
      "id": "F1",
      "severity": "IMPORTANT",
      "title": "Missing changelog entry",
      "area": "CHANGELOG.md",
      "fix": "Add a Fixes entry for PR #<PR>"
    }
  ],
  "tests": {
    "ran": ["pnpm test -- ..."],
    "gaps": ["..."],
    "result": "pass"
  }
}
\`\`\`

\`prepare-pr\` resolves all \`BLOCKER\` and \`IMPORTANT\` findings from this file.

## Coding Agent

Use ChatGPT 5.3 Codex High. Fall back to 5.2 Codex High or 5.3 Codex Medium if necessary.

## PR quality bar

- Do not trust PR code by default.
- Do not merge changes you cannot validate with a reproducible problem and a tested fix.
- Keep types strict. Do not use \`any\` in implementation code.
- Keep external-input boundaries typed and validated, including CLI input, environment variables, network payloads, and tool output.
- Keep implementations properly scoped. Fix root causes, not local symptoms.
- Identify and reuse canonical sources of truth so behavior does not drift across the codebase.
- Harden changes. Always evaluate security impact and abuse paths.
- Understand the system before changing it. Never make the codebase messier just to clear a PR queue.

## Rebase and conflict resolution

Before any substantive review or prep work, **always rebase the PR branch onto current \`main\` and resolve merge conflicts first**. A PR that cannot cleanly rebase is not ready for review — fix conflicts before evaluating correctness.

- During \`prepare-pr\`: rebase onto \`main\` as the first step, before fixing findings or running gates.
- If conflicts are complex or touch areas you do not understand, stop and escalate.
- Prefer **rebase** for linear history; **squash** when commit history is messy or unhelpful.

## Commit and changelog rules

- In normal \`prepare-pr\` runs, commits are created via \`scripts/committer "<msg>" <file...>\`. Use it manually only when operating outside the skill flow; avoid manual \`git add\`/\`git commit\` so staging stays scoped.
- Follow concise, action-oriented commit messages (e.g., \`CLI: add verbose flag to send\`).
- During \`prepare-pr\`, use concise, action-oriented subjects **without** PR numbers or thanks; reserve \`(#<PR>) thanks @<pr-author>\` for the final merge/squash commit.
- Group related changes; avoid bundling unrelated refactors.
- Changelog workflow: keep the latest released version at the top (no \`Unreleased\`); after publishing, bump the version and start a new top section.
- When working on a PR: add a changelog entry with the PR number and thank the contributor (mandatory in this workflow).
- When working on an issue: reference the issue in the changelog entry.
- In this workflow, changelog is always required even for internal/test-only changes.

## Gate policy

In fresh worktrees, dependency bootstrap is handled by wrappers before local gates. Manual equivalent:

\`\`\`sh
pnpm install --frozen-lockfile
\`\`\`

Gate set:

- Always: \`pnpm build\`, \`pnpm check\`
- \`pnpm test\` required unless high-confidence docs-only criteria pass.

## Co-contributor and clawtributors

- If we squash, add the PR author as a co-contributor in the commit body using a \`Co-authored-by:\` trailer.
- When maintainer prepares and merges the PR, add the maintainer as an additional \`Co-authored-by:\` trailer too.
- Avoid \`--auto\` merges for maintainer landings. Merge only after checks are green so the maintainer account is the actor and attribution is deterministic.
- For squash merges, set \`--author-email\` to a reviewer-owned email with fallback candidates; if merge fails due to author-email validation, retry once with the next candidate.
- If you review a PR and later do work on it, land via merge/squash (no direct-main commits) and always add the PR author as a co-contributor.
- When merging a PR: leave a PR comment that explains exactly what we did, include the SHA hashes, and record the comment URL in the final report.
- Manual post-merge step for new contributors: run \`bun scripts/update-clawtributors.ts\` to add their avatar to the README "Thanks to all clawtributors" list, then commit the regenerated README.

## Review mode vs landing mode

- **Review mode (PR link only):** read \`gh pr view\`/\`gh pr diff\`; **do not** switch branches; **do not** change code.
- **Landing mode (exception path):** use only when normal \`review-pr -> prepare-pr -> merge-pr\` flow cannot safely preserve attribution or cannot satisfy branch protection. Create an integration branch from \`main\`, bring in PR commits (**prefer rebase** for linear history; **merge allowed** when complexity/conflicts make it safer), apply fixes, add changelog (+ thanks + PR #), run full gate **locally before committing** (\`pnpm build && pnpm check && pnpm test\`), commit, merge back to \`main\`, then \`git switch main\` (never stay on a topic branch after landing). Important: the contributor needs to be in the git graph after this!

## Pre-review safety checks

- Before starting a review when a GH Issue/PR is pasted: \`review-pr\`/\`scripts/pr-review\` should create and use an isolated \`.worktrees/pr-<PR>\` checkout from \`origin/main\` automatically. Do not require a clean main checkout, and do not run \`git pull\` in a dirty main checkout.
- PR review calls: prefer a single \`gh pr view --json ...\` to batch metadata/comments; run \`gh pr diff\` only when needed.
- PRs should summarize scope, note testing performed, and mention any user-facing changes or new flags.
- Read \`docs/help/submitting-a-pr.md\` ([Submitting a PR](https://docs.openclaw.ai/help/submitting-a-pr)) for what we expect from contributors.

## Unified workflow

Entry criteria:

- PR URL/number is known.
- Problem statement is clear enough to attempt reproduction.
- A realistic verification path exists (tests, integration checks, or explicit manual validation).

### 1) \`review-pr\`

Purpose:

- Review only: correctness, value, security risk, tests, docs, and changelog impact.
- Produce structured findings and a recommendation.

Expected output:

- Recommendation: ready, needs work, needs discussion, or close.
- \`.local/review.md\` with actionable findings.

Maintainer checkpoint before \`prepare-pr\`:

\`\`\`
What problem are they trying to solve?
What is the most optimal implementation?
Can we fix up everything?
Do we have any questions?
\`\`\`

Stop and escalate instead of continuing if:

- The problem cannot be reproduced or confirmed.
- The proposed PR scope does not match the stated problem.
- The design introduces unresolved security or trust-boundary concerns.

### 2) \`prepare-pr\`

Purpose:

- Make the PR merge-ready on its head branch.
- Rebase onto current \`main\` first, then fix blocker/important findings, then run gates.
- In fresh worktrees, bootstrap dependencies before local gates (\`pnpm install --frozen-lockfile\`).

Expected output:

- Updated code and tests on the PR head branch.
- \`.local/prep.md\` with changes, verification, and current HEAD SHA.
- Final status: \`PR is ready for /merge-pr\`.

Maintainer checkpoint before \`merge-pr\`:

\`\`\`
Is this the most optimal implementation?
Is the code properly scoped?
Is the code properly reusing existing logic in the codebase?
Is the code properly typed?
Is the code hardened?
Do we have enough tests?
Do we need regression tests?
Are tests using fake timers where appropriate? (e.g., debounce/throttle, retry backoff, timeout branches, delayed callbacks, polling loops)
Do not add performative tests, ensure tests are real and there are no regressions.
Do you see any follow-up refactors we should do?
Did any changes introduce any potential security vulnerabilities?
Take your time, fix it properly, refactor if necessary.
\`\`\`

Stop and escalate instead of continuing if:

- You cannot verify behavior changes with meaningful tests or validation.
- Fixing findings requires broad architecture changes outside safe PR scope.
- Security hardening requirements remain unresolved.

### 3) \`merge-pr\`

Purpose:

- Merge only after review and prep artifacts are present and checks are green.
- Use deterministic squash merge flow (\`--match-head-commit\` + explicit subject/body with co-author trailer), then verify the PR ends in \`MERGED\` state.
- If no required checks are configured on the PR, treat that as acceptable and continue after branch-up-to-date validation.

Go or no-go checklist before merge:

- All BLOCKER and IMPORTANT findings are resolved.
- Verification is meaningful and regression risk is acceptably low.
- Changelog is updated (mandatory) and docs are updated when required.
- Required CI checks are green and the branch is not behind \`main\`.

Expected output:

- Successful merge commit and recorded merge SHA.
- Worktree cleanup after successful merge.
- Comment on PR indicating merge was successful.

Maintainer checkpoint after merge:

- Were any refactors intentionally deferred and now need follow-up issue(s)?
- Did this reveal broader architecture or test gaps we should address?
- Run \`bun scripts/update-clawtributors.ts\` if the contributor is new.
`,
};

/** Template Registry ─────────────────────────────────────────────────────── */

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
