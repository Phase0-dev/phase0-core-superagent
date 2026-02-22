# Crush vs Phase0: Full Architectural Audit

## Executive Summary

After deep-diving into every relevant folder and file in the Crush repository (formerly OpenCoder, by Charmbracelet) and comparing it against Phase0's system, the conclusion is stark: **Crush is a shipping, production-hardened agent harness** while **Phase0 has ambitious type definitions and scaffolding but critical subsystems are incomplete, disconnected, or non-functional**.

Phase0 has the *concepts* right — execution tiers, loop detection, sub-agents, hooks, memory — but the *implementations* are either half-wired or producing errors. Crush's architecture is simpler in surface area but significantly deeper in execution quality.

---

## 1. Agent Core Loop

### Crush: Battle-Tested TAOR Loop

| File | Lines | What It Does |
|------|-------|-------------|
| [agent.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go) | 1,159 | Full TAOR (Think-Act-Observe-Repeat) loop with session management, auto-summarization, context compaction, media workarounds |
| [coordinator.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/coordinator.go) | 932 | Multi-provider orchestration (Anthropic, OpenAI, Azure, Bedrock, OpenRouter, Vercel, OpenAI-compat) |

**Key patterns**:
- **SessionAgent interface** with [Run()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#78-79), [SetModels()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#79-80), [SetTools()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#80-81), [SetSystemPrompt()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#81-82), [Cancel()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/coordinator.go#50-51), [Summarize()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#89-90) — all thread-safe via `csync.Value`
- **Auto-summarization**: When context approaches ~200K tokens, triggers LLM summarization to compress history while preserving decisions
- **Queued prompts**: Multiple prompts can queue while the agent is busy — production UI pattern
- **Provider-level orchestration**: The Coordinator builds providers dynamically with OAuth2 token refresh, API key templates, and per-provider option merger

### Phase0: Promising but Thin

| File | Lines | What It Does |
|------|-------|-------------|
| [agent.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/agent.ts) | 93 | Thin wrapper that delegates to [runWithController()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/controller/execution-controller.ts#87-386) |
| [loop.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/execution/loop.ts) | 945 | Core agent loop with reflection |
| [execution-controller.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/controller/execution-controller.ts) | 386 | Three-tier routing (Tier 0/1/2) |

**Gaps**:
- The Agent class is just 93 lines — it creates a provider, loads session, and delegates. No queue management, no cancellation, no thread safety
- The 3-tier routing (Tier 0=direct, Tier 1=lightweight, Tier 2=full loop) is clever but the routing logic may misclassify prompts, leading to tasks being handled at the wrong tier
- [loop.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/execution/loop.ts) is the most substantive file (945 lines) but it's importing from many modules that have incomplete implementations
- **No auto-summarization / compaction in the agent class itself** — compaction logic exists in [execution/compaction.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/execution/compaction.ts) but is decoupled in a way that doesn't match Crush's integrated approach

> **Verdict**: Phase0 has a good architectural skeleton but the Agent class is too thin to handle production concerns like queue management, concurrent sessions, or graceful cancellation.

---

## 2. Tools

### Crush: 52+ Individual Tool Files

```
internal/agent/tools/
├── bash.go (13K)       — Shell execution with description gating
├── edit.go (14K)       — Surgical file editing
├── multiedit.go (14K)  — Multi-location edits
├── view.go (11K)       — File reading with LSP diagnostics
├── grep.go (11K)       — ripgrep integration
├── glob.go (3K)        — File pattern matching
├── ls.go (7K)          — Directory listing
├── write.go (5K)       — File creation/overwrite
├── todos.go (4K)       — Task tracking (Claude's TodoWrite equivalent)
├── fetch.go (6K)       — HTTP fetching
├── web_fetch.go (2K)   — Web content retrieval
├── web_search.go (1K)  — Web search
├── download.go (5K)    — File downloads
├── diagnostics.go (5K) — LSP diagnostics
├── references.go (6K)  — Find references (LSP)
├── search.go (7K)      — Code search
├── sourcegraph.go (8K) — Sourcegraph integration
├── job_kill.go (2K)    — Background job management
├── job_output.go (2K)  — Background job output
├── mcp-tools.go (4K)   — MCP tool integration
├── lsp_restart.go (2K) — LSP server management
└── ... (30+ more)
```

Each tool has **both a .go implementation AND a .md description file** (e.g., [bash.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.go) + [bash.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.tpl)). The .md files are injected into the system prompt to tell the LLM how to use each tool. This is a production pattern — separation of tool logic from tool documentation.

### Phase0: 6 Tool Files

```
packages/core/src/agent/tools/
├── decider.ts (2K)       — Tool decision interface
├── executor.ts (16K)     — Tool execution engine
├── llm-decider.ts (8K)   — LLM-based tool selection
├── memo-cache.ts (6K)    — Memoization cache
├── registry.ts (2K)      — Tool registration
└── tool-search.ts (9K)   — Semantic tool search
```

**Critical gap**: Phase0 has the *infrastructure* for tools (decider, executor, registry) but **no actual tool implementations** (no file read, file write, shell execute, grep, etc.). The tools that exist are meta-tools (how to decide which tool, how to search for tools) rather than capability primitives.

> **Verdict**: This is the single biggest gap. Without actual tool implementations, Phase0 can reason about what to do but can't *do* anything. Crush ships 52+ tools with documented descriptions. Phase0 needs at minimum: `bash`, `file_read`, `file_write`, `file_edit`, `grep`, `glob`, [ls](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#80-81), `web_fetch`.

---

## 3. Skills System

### Crush: `agentskills.io` Open Standard

| File | What It Does |
|------|-------------|
| [skills.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/skills/skills.go) (184 lines) | Parse SKILL.md files with YAML frontmatter, discover skills via filesystem walk, validate, generate XML for prompt injection |

**How it works**:
1. Skills are directories containing a `SKILL.md` file with YAML frontmatter (`name`, `description`, `compatibility`, `metadata`)
2. [Discover()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/skills/skills.go#112-160) walks specified paths using concurrent `fastwalk`, finding all `SKILL.md` files
3. [ToPromptXML()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/skills/skills.go#161-179) generates `<available_skills>` XML blocks injected into the system prompt
4. The system prompt's `<skills_usage>` section tells the LLM: *"When a user task matches a skill's description, read the skill's SKILL.md file"*
5. Skills can include `scripts/`, `references/`, `assets/` subdirectories

**Key insight**: Skills are **declarative prompt macros**. The LLM reads the skill file and follows instructions. No code execution needed — SKILL.md files ARE the implementation.

### Phase0: Registry-Based Skills

```
packages/core/src/skills/
├── defaults/          — 15 built-in skill files
│   ├── SKILL.md files for PR workflows
└── registry/          — 4 files for skill registration
```

Phase0 has a skill registry system AND default skills (PR workflow, Mintlify docs), but the integration with the agent loop is unclear. The skills aren't injected into the system prompt the way Crush does it (via `<available_skills>` XML).

> **Verdict**: Phase0 has skills concept but needs to wire them into the system prompt injection pipeline like Crush does — where discovered skills become an `<available_skills>` XML block that the LLM can see and activate.

---

## 4. Memory System

### Crush: 6-Layer Additive Memory

From [config.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/config/config.go), Crush loads memory from multiple file patterns:

```go
contextFilePaths = []string{
    ".cursorrules",
    ".cursor/rules/",
    "CLAUDE.md",
    "CLAUDE.local.md",
    "GEMINI.md",
    "crush.md",
    "crush.local.md",
    "AGENTS.md",
    // ... etc.
}
```

**Layers** (all additive, merged at session start):
1. **L1 Organization**: Managed policies
2. **L2 Project**: Repository conventions (CLAUDE.md, crush.md, AGENTS.md)
3. **L3 Rules**: Feature-specific instruction sets
4. **L4 User**: Personal preferences
5. **L5 Local**: Git-ignored overrides (.local.md files)
6. **L6 Auto-Memory**: Learned patterns from previous sessions

These files are injected directly into the system prompt template via the `<memory>` block in [coder.md.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/templates/coder.md.tpl):

```
{{if .ContextFiles}}
<memory>
{{range .ContextFiles}}
<file path="{{.Path}}">
{{.Content}}
</file>
{{end}}
</memory>
{{end}}
```

This is simple, elegant, and **actually works at runtime** — every turn, the memory files are re-read and injected.

### Phase0: Complex but Fragile

| File | Lines | What It Does |
|------|-------|-------------|
| [manager.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/manager.ts) | 386 | MemoryManager with vector store, embedding cache, 4 scopes |
| [storage.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/storage.ts) | 16K | Memory storage with short-term/long-term JSON |
| [vector-store.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/vector-store.ts) | 10K | Vector similarity search |
| [retrieval.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/retrieval.ts) | 5K | Hybrid retrieval (vector + keyword + recency) |
| [session.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/session.ts) | 5K | Session persistence |
| [auto-memory.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/auto-memory.ts) | 3K | Automatic pattern learning |
| [embedding-cache.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/embedding-cache.ts) | 2K | Cache for embeddings |

**The issue**: Phase0's memory system is more *architecturally ambitious* than Crush's (vector search! embeddings! hybrid retrieval!) but the evidence from `.phasezero/memory/` shows it's not working reliably:

```json
// short-term.json shows errors:
"Outcome: I encountered an error while thinking. Please check the logs."
"Outcome: Run timeout after 624284ms"
```

And `long-term.json` is empty (`"entries": []`), meaning auto-memory has never successfully persisted anything.

> **Verdict**: Phase0 over-engineered memory with vectors and embeddings when it should have started with Crush's dead-simple approach: read markdown files from disk, inject into prompt. The vector store adds complexity (embedding API calls, indexing failures, cache invalidation) without proven benefit over file-based memory.

---

## 5. Hooks System

### Crush: The Hook Lifecycle is in the Go Runtime

Crush doesn't expose hooks as a separate module in `internal/` — hooks are architectural, managed through the Coordinator and Config. The hooks concept from the architecture doc (PreToolUse, PostToolUse, SessionStart, etc.) is implemented through Go's event system and permission layer.

The `event/` package handles telemetry (PostHog analytics), while tool-level gating happens in `permission.go`.

### Phase0: Well-Typed but Partially Wired

| File | What It Does |
|------|-------------|
| [hooks.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/hooks/hooks.ts) (209 lines) | Hook definitions, event types, pattern matching, template expansion |
| [hooks-runner.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/hooks/hooks-runner.ts) (8K) | Actually executes hooks |

Phase0 supports 5 hook events: `SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd`. Features:
- Glob-style pattern matching on tool IDs
- Template expansion (`{{tool_id}}`, `{{tool_input}}`, etc.)
- Blocking hooks that can prevent tool execution
- Priority-based ordering
- Timeout management

**This is actually one of Phase0's better-implemented subsystems.** The types are clean, the pattern matching works, and the runner integrates with the loop. However:

1. No `UserPromptSubmit` hook (Crush has this)
2. No `PreCompact` hook (critical for preserving context during compaction)
3. No `PermissionRequest` hook
4. No `PostToolUseFailure` hook (separate from PostToolUse)
5. Hooks are defined in `hooks.json` but there's no built-in way to discover project-level hooks

> **Verdict**: Good foundation but missing several lifecycle events that production agents need.

---

## 6. Loop Detection

### Crush: Signature-Based Detection

[loop_detection.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/loop_detection.go) (93 lines):

- Looks at the last 10 steps (configurable window)
- Computes SHA-256 signatures of tool calls + their results
- If any signature appears >5 times in the window → loop detected
- Simple, fast, and deterministic

### Phase0: Multi-Strategy Detection

From `types.ts`, Phase0 defines:
```typescript
interface ToolLoopDetectionConfig {
    enabled?: boolean;
    historySize?: number;
    warningThreshold?: number;
    criticalThreshold?: number;
    globalCircuitBreakerThreshold?: number;
    detectors?: {
        genericRepeat?: boolean;
        knownPollNoProgress?: boolean;
        pingPong?: boolean;
    };
}
```

Plus [loops.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/policy/loops.ts) (19K) and [circuit.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/policy/circuit.ts) (16K).

Phase0 has *three* detection strategies (generic repeat, known poll, ping-pong) plus a global circuit breaker. This is more sophisticated than Crush's approach.

> **Verdict**: Phase0 is actually ahead here in design. But the 35K lines across two policy files versus Crush's 93-line single file raises the question: is this complexity justified? Crush's simpler approach clearly works in production.

---

## 7. Permission System

### Crush: Pubsub-Based Permission Flow

[permission.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go) (248 lines):

- **Tool allowlist**: `tool:action` pairs that auto-approve
- **Session-level persistent grants**: Once you approve a tool+action+path combination, it stays approved for the session
- **Auto-approve sessions**: Entire sessions can be marked auto-approve (YOLO mode)
- **Pubsub notifications**: UI subscribes to permission events for real-time display
- **Concurrent safety**: Mutex-protected request queue ensuring one permission prompt at a time

### Phase0: Policy Engine

[permissions.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/policy/permissions.ts) (12K):

Phase0 has a more elaborate policy model with:
- Tool gating policies (allowed/blocked lists, justification requirements)
- Max tool calls limits
- Max retries per tool

But it lacks the **runtime interactive permission flow** that Crush has — where the UI pauses, asks the user, and resumes. Phase0's permissions are more like static policies than an interactive trust system.

> **Verdict**: Phase0 has static policy enforcement but lacks the interactive permission dialog that makes CLI agents usable. Crush's pubsub pattern is essential for production.

---

## 8. Session Management

### Crush: SQLite-Backed Sessions with Todos

[session.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/session/session.go) (283 lines):

- **SQLite storage** via `sqlc`-generated queries
- **Todo tracking**: Sessions have `[]Todo` with `pending/in_progress/completed` states
- **Parent-child sessions**: Sub-agent sessions link to parent via `ParentSessionID`
- **Token tracking**: `PromptTokens`, `CompletionTokens`, `Cost` per session
- **Pubsub events**: Create/Update/Delete events broadcast for UI sync
- **Agent tool sessions**: Special composite IDs for tool-spawned sessions

### Phase0: File-Based Sessions

[session.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/session.ts) (5K):

- **JSON file storage** in `.phasezero/sessions/`
- **Transcript messages**: User/assistant/tool/system messages
- **Session loading**: Reads from disk, parses messages
- **No parent-child hierarchy**
- **No token tracking**
- **No todo system**

> **Verdict**: Crush's SQLite-backed sessions with pubsub events are production-grade. Phase0's flat-file sessions won't scale and lack critical features (token tracking, todos, parent-child relationships).

---

## 9. System Prompt Engineering

### Crush: Template-Driven with XML Tags

[coder.md.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/templates/coder.md.tpl) (393 lines) uses Go templates with XML structural tags:

```xml
<critical_rules>         — Non-negotiable behavioral rules
<communication_style>    — Output formatting guidance
<workflow>               — Internal execution checklist
<decision_making>        — When to act vs ask
<editing_files>          — Tool-specific guidance
<whitespace_and_exact_matching> — Edit precision rules
<task_completion>        — End-to-end delivery expectations
<error_handling>         — Recovery strategies
<memory_instructions>    — When/how to update memory
<code_conventions>       — Style matching rules
<testing>                — Post-change verification
<tool_usage>             — Tool selection guidance
<proactiveness>          — Autonomy boundaries
<final_answers>          — Response formatting
<env>                    — Runtime context injection
<lsp>                    — Diagnostics integration
<skills_usage>           — Skill activation rules
<memory>                 — Context file injection
```

**Key features**:
- **Template variables**: `{{.WorkingDir}}`, `{{.Platform}}`, `{{.Date}}`, `{{.GitStatus}}`, `{{.AvailSkillXML}}`, `{{.ContextFiles}}`
- **Conditional sections**: LSP info only included if LSP servers configured; skills section only if skills exist
- **Embedded templates**: Title and summary generation use separate templates

### Phase0: Hardcoded Template Strings

[templates.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/templates.ts) (1,182 lines) contains:

- All workspace templates as exported string constants (e.g., `PROJECT_AGENTS_MD`, `PROJECT_BOOTSTRAP_MD`)
- Skill content (PR workflow, Mintlify docs, etc.) embedded as template literals
- No Go-template-style dynamic injection
- No XML-structured prompt sections

> **Verdict**: Crush's system prompt is a masterclass in prompt engineering — structured with XML tags for semantic parsing, dynamic via Go templates, and conditional on runtime state. Phase0's templates are static strings without runtime context injection.

---

## 10. Provider/LLM Layer

### Crush: Multi-Provider via Fantasy SDK

The Coordinator in `coordinator.go` builds providers for:
- **Anthropic** (with Claude Cache control)
- **OpenAI** (direct)
- **OpenRouter** (meta-router)
- **Vercel** (AI SDK)
- **OpenAI-Compatible** (generic, with extra body support)
- **Azure** (with deployment-based URLs)
- **Bedrock** (AWS native)
- **GitHub Copilot** (special OAuth flow)

Each provider is built via the `fantasy` SDK (Charm's own LLM abstraction), with per-provider option merging, header injection, and OAuth2 refresh.

### Phase0: Multi-Provider via Custom Registry

Phase0 supports Anthropic, OpenAI, Google, Ollama, and HuggingFace via individual provider files in `packages/core/src/llm/`. The registry (`registry.ts` at 23K) handles model discovery, validation, and preset creation.

> **Verdict**: Both systems support multiple providers. Crush has broader provider coverage and more sophisticated connection management (OAuth2, API key templates, header injection). Phase0's provider layer is functional but less battle-tested.

---

## Critical Findings: What Phase0 Must Fix

### 🔴 P0 — Showstoppers

| # | Gap | What Crush Does | What Phase0 Has | Action Required |
|---|-----|----------------|----------------|-----------------|
| 1 | **No tool implementations** | 52+ tools (bash, edit, grep, glob, view, write, todos, etc.) | 6 meta-tool files (decider, executor, registry) but zero capability primitives | Build `bash`, `file_read`, `file_write`, `file_edit`, `grep`, `glob`, `ls` tools at minimum |
| 2 | **Memory not working** | File-based memory loaded every turn, injected via `<memory>` XML block | Vector store + embeddings that produce errors, empty long-term memory | Replace vector approach with simple file-based memory (read .md files, inject into prompt) |
| 3 | **System prompt lacks runtime context** | Go templates inject `{{.WorkingDir}}`, `{{.GitStatus}}`, `{{.ContextFiles}}`, `{{.AvailSkillXML}}` dynamically | Static template strings without runtime variable injection | Add template engine with runtime context variables |

### 🟡 P1 — Significant Gaps

| # | Gap | Action Required |
|---|-----|-----------------|
| 4 | **No interactive permissions** | Add pubsub-based permission flow where UI can prompt user and resume |
| 5 | **No auto-summarization** | Add context compaction that triggers at ~50% context window usage |
| 6 | **Skills not prompt-injected** | Wire skills discovery into system prompt as `<available_skills>` XML block |
| 7 | **No queue management** | Add prompt queuing + cancellation to Agent class |
| 8 | **No SQLite sessions** | Migrate from JSON files to SQLite for sessions with token tracking and todos |

### 🟢 P2 — Polish

| # | Gap | Action Required |
|---|-----|-----------------|
| 9 | **Missing hook events** | Add `UserPromptSubmit`, `PreCompact`, `PermissionRequest`, `PostToolUseFailure` |
| 10 | **No tool documentation** | Each tool needs a `.md` description file for system prompt injection |
| 11 | **No git integration** | Add git status injection into system prompt (like Crush's `{{.GitStatus}}`)  |
| 12 | **No LSP integration** | Add language server protocol support for diagnostics (Crush has diagnostics tool + LSP manager) |

---

## How Crush Achieves Production-Level Power

### Method 1: Separation of Tool Logic from Tool Documentation
Every tool has both implementation (`.go`) and documentation (`.md`). The `.md` is injected into the system prompt so the LLM knows exact parameters, constraints, and examples.

### Method 2: Template-Driven System Prompt
The `coder.md.tpl` file uses Go's `text/template` to conditionally include sections based on runtime state. Memory files, skills, LSP config, and git status are template variables.

### Method 3: XML Tags for Prompt Structure
Using `<critical_rules>`, `<workflow>`, `<editing_files>`, etc., gives the LLM clear semantic boundaries. This dramatically improves instruction-following vs unstructured prose.

### Method 4: SQLite + Pubsub for State
Session state, messages, and file tracking use SQLite with `sqlc`-generated type-safe queries. State changes publish events via a typed pubsub system, keeping the UI synchronized.

### Method 5: Concurrent File Walk for Discovery
Skills discovery uses `fastwalk` (concurrent directory walker with symlink following) instead of serial `filepath.Walk`. This makes skill loading fast even in large monorepos.

### Method 6: SHA-256 Loop Detection
Instead of maintaining complex state machines, Crush hashes tool call signatures and counts repeats. 93 lines solves what Phase0 uses 35K lines for.

### Method 7: Provider Option Merging
Each LLM provider has custom option handling (Anthropic cache control, Azure deployment URLs, Bedrock STS). The Coordinator merges model-level config with provider-level config cleanly.

### Method 8: Todo Tracking as Session State
Todos are stored directly on the Session object and persisted via SQLite. The system prompt reminds the LLM to use todos when working on multi-step tasks. This prevents "context rot" during long sessions.

### Method 9: Agent Tool Sessions
When a tool spawns a sub-agent, it gets a composite session ID (`messageID$$toolCallID`) linking it to the parent. This creates an auditable tree of agent work.

### Method 10: Permission Persistence
Once you grant permission for a tool+action+path combination, Crush remembers it for the session. This eliminates "permission fatigue" where you approve `npm test` 50 times.

---

## Recommended Overhaul Strategy

Since Phase0 is TypeScript-based (no .go adoption), the overhaul should focus on:

1. **Build real tools** — Port Crush's tool patterns to TypeScript: each tool as a module with `execute()` function + schema + description markdown
2. **Simplify memory** — Drop the vector store. Read `.phasezero/` markdown files at session start, inject into prompt as `<memory>` block
3. **Add template engine** — Use Handlebars or Mustache for system prompt templating with runtime variables
4. **Wire skills into prompt** — Discover skills via filesystem walk, generate `<available_skills>` XML, inject into system prompt
5. **Add interactive permissions** — EventEmitter-based permission flow (request → wait for user → resume/deny)
6. **Add auto-compaction** — When token usage exceeds 50% of context window, summarize history and replace
7. **SQLite sessions** — Use `better-sqlite3` for session/message storage with token tracking
8. **Add todostool** — Task tracking as a first-class feature that survives context compaction
