# Phase0 Production-Level Overhaul — Implementation Plan

Overhaul Phase0's agent system to match Crush's production-level capabilities by **directly porting patterns and code structures** from Crush's TypeScript-translatable Go implementations.

> [!IMPORTANT]
> We are **not abstractly reinterpreting** Crush's concepts. For each item below, we reference the exact Crush source files to port from, preserving their architecture, naming, and patterns.

---

## Proposed Changes

### P0-1: Build Real Tool Implementations

Crush ships **52+ individual tool files** — each with an implementation [.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/main.go) file AND a documentation [.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/README.md) file. Phase0 has zero capability primitives. This is the #1 showstopper.

> [!CAUTION]
> Without real tools, the agent can reason but can't *do* anything. All other improvements are meaningless without this.

#### Crush Source Files to Port

| Crush File | Lines | Phase0 Target | What It Does |
|------------|-------|---------------|-------------|
| [bash.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.go) | 438 | `tools/bash.ts` | Shell exec with banned command blocklist, permission gating, auto-background for long-running commands, output truncation |
| [bash.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.tpl) | — | `tools/bash.md` | Tool description injected into system prompt |
| [view.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/view.go) | ~300 | `tools/file-read.ts` | Read file with line ranges, LSP diagnostics |
| [edit.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/edit.go) | ~400 | `tools/file-edit.ts` | Surgical find/replace with exact match validation |
| [write.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/write.go) | ~150 | `tools/file-write.ts` | Create/overwrite files with permission check |
| [grep.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/grep.go) | ~300 | `tools/grep.ts` | ripgrep integration with output formatting |
| [glob.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/glob.go) | ~100 | `tools/glob.ts` | File pattern matching |
| [ls.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/ls.go) | ~250 | `tools/ls.ts` | Directory listing with gitignore respect |
| [todos.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.go) | 135 | `tools/todos.ts` | Session-persisted task tracking with `pending/in_progress/completed` states |
| [todos.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.md) | 91 | [tools/todos.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.md) | When to use/not use, task management rules, completion requirements |

**Architecture pattern** — Each Crush tool follows this structure (port exactly):

```typescript
// 1. Typed params (from JSON schema annotations)
interface BashParams {
  description: string;  // Brief description of command
  command: string;      // The command to execute
  working_dir?: string; // Working directory (defaults to cwd)
  run_in_background?: boolean;
}

// 2. Embedded description from .md file
const DESCRIPTION = fs.readFileSync("./bash.md", "utf-8");

// 3. Permission check before execution
const permitted = await permissions.request({ toolName: "bash", action: "execute", ... });

// 4. Execute with output truncation + metadata
// 5. Return structured response with metadata for UI
```

**Key Crush patterns to adopt directly**:
- **Banned command blocklist** ([bash.go:69-140](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.go#L69-L140)): 60+ blocked commands (curl, wget, sudo, apt, etc.)
- **Safe command allowlist** for auto-approve: [cat](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/tools/executor.ts#114-120), [ls](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/agent.go#80-81), `echo`, `head`, `tail`, `wc` etc.
- **Auto-background threshold** ([bash.go:49](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.go#L49)): Commands running >1 minute auto-convert to background
- **Output truncation** ([bash.go:412-423](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.go#L412-L423)): Keep first half + last half of output, show `[N lines truncated]`

#### [NEW] `packages/core/src/agent/tools/implementations/` directory

Create a new directory with individual tool files. Each exports a function matching this interface:

```typescript
export interface ToolImplementation {
  name: string;
  description: string;           // Loaded from .md file
  schema: ToolInputSchema;       // JSON Schema for LLM
  run: (ctx: ToolContext) => Promise<ToolResult>;
}
```

---

### P0-2: Fix Memory System

Phase0's memory has two parallel systems that don't work together:
1. **[storage.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/storage.ts)** (435 lines) — Short/long-term JSON files with atomic writes and LLM compression ✅ well-coded
2. **[manager.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/manager.ts)** (386 lines) — Vector store with embeddings that produces errors ❌ not working

Crush's approach: **Read [.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/README.md) files, inject into prompt as `<memory>` block.** No vectors. No embeddings.

#### Crush Source Pattern

From [coder.md.tpl:384-392](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/templates/coder.md.tpl#L384-L392):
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

From [config.go:39-52](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/config/config.go#L39-L52): Context files loaded from multiple paths including `CLAUDE.md`, [AGENTS.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/AGENTS.md), `crush.md`, `.cursorrules` etc.

From [init.go:65-91](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/config/init.go#L65-L91): Check if any context file exists in the project directory.

From [lookup.go:19-51](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/fsext/lookup.go#L19-L51): Traverse up from CWD to root finding context files with ownership checking.

#### What to Change

1. **Keep [storage.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/storage.ts) as-is** — it's solid code for short/long-term JSON persistence
2. **Simplify [manager.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/manager.ts)** — remove vector store dependency, use keyword + recency scoring instead
3. **Add `.phasezero/MEMORY.md` injection** — Phase0's [context/builder.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts) already loads `MEMORY.md` ([builder.ts:270-284](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts#L270-L284)) ✅
4. **Add context file discovery** — Port Crush's [fsext/lookup.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/fsext/lookup.go) pattern: walk up from CWD, find all `.phasezero/`, [AGENTS.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/AGENTS.md), etc.
5. **Fix the [compressShortToLong](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/storage.ts#256-415) flow** — It exists ([storage.ts:264-413](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/storage.ts#L264-L413)) but is never called successfully

#### [MODIFY] [manager.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/manager.ts)

Remove vector store dependency from the core retrieval path. Use keyword matching + recency as primary retrieval method, with optional vector enhancement when embeddings are available.

---

### P0-3: System Prompt Template Engine

Phase0's [templates.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/templates.ts) is 1,182 lines of static string constants. Crush's [coder.md.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/templates/coder.md.tpl) is a 393-line Go template with **runtime variable injection**.

#### Crush Source Pattern

From [coder.md.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/templates/coder.md.tpl): XML-structured sections (`<critical_rules>`, `<workflow>`, `<editing_files>`, `<memory>`) with template variables:

```
Working directory: {{.WorkingDir}}
Platform: {{.Platform}}
Today's date: {{.Date}}
Git status: {{.GitStatus}}
Available skills: {{.AvailSkillXML}}
Context files: {{.ContextFiles}}
```

#### What to Change

1. **Convert static templates to a template engine** — Use Handlebars or simple `{{var}}` replacement
2. **Add XML structural tags** — Each prompt section gets semantic XML wrapping for LLM instruction clarity
3. **Add runtime variables** — `projectRoot`, `platform`, [date](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/message/message.go#26-27), `gitStatus`, `availableSkills`, `memoryFiles`
4. **Conditional sections** — Skills block only if skills exist; LSP block only if configured

#### [MODIFY] [templates.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/templates.ts)

Add a `renderSystemPrompt(vars: SystemPromptVars)` function that compiles the template with runtime context.

#### [MODIFY] [system.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/system.ts)

Update the system prompt builder to call `renderSystemPrompt()` with current runtime values.

---

### P1-1: Wire Skills into Prompt Injection

Crush discovers SKILL.md files and converts them to `<available_skills>` XML injected into the system prompt.

#### Crush Source Pattern

From [skills.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/skills/skills.go):
```go
func ToPromptXML(skills []*Skill) string {
    sb.WriteString("<available_skills>\n")
    for _, s := range skills {
        fmt.Fprintf(&sb, "  <skill><name>%s</name><description>%s</description><location>%s</location></skill>\n", ...)
    }
    sb.WriteString("</available_skills>")
}
```

From [coder.md.tpl:373-381](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/templates/coder.md.tpl#L373-L381):
```
{{- if .AvailSkillXML}}
{{.AvailSkillXML}}
<skills_usage>
When a user task matches a skill's description, read the skill's SKILL.md file...
</skills_usage>
{{end}}
```

#### What to Change

Phase0's [context/builder.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts) already has tool definition injection ([builder.ts:303-318](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts#L303-L318)) but uses semantic search. Add dedicated skills XML generation matching Crush's pattern.

#### [MODIFY] [builder.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts)

Add skills XML generation as a context chunk with priority 82.

---

### P1-2: Interactive Permissions via EventEmitter

Crush uses a pubsub-based permission flow where the agent pauses, the UI shows a prompt, and the user grants/denies. Phase0 has static policy enforcement but no interactive flow.

#### Crush Source Pattern

From [permission.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go):
- [Request()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go#50-51) — Creates a pending request, publishes to subscribers, blocks on response channel
- [Grant()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go#97-113)/[Deny()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go#49-50) — Resolves the pending request via the response channel
- [GrantPersistent()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go#47-48) — Adds to session allowlist for same tool+action+path combos
- [AutoApproveSession()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/permission/permission.go#51-52) — YOLO mode for a session

From [broker.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/pubsub/broker.go):
- Generic typed broker with buffered channels and backpressure handling

#### What to Change

#### [NEW] `packages/core/src/agent/policy/event-permissions.ts`

Port Crush's permission service using Node.js `EventEmitter`:

```typescript
class PermissionService extends EventEmitter {
  async request(opts: PermissionRequest): Promise<boolean> {
    // Check allowlist → auto-approve session → emit event → wait for response
  }
  grant(requestId: string, persistent?: boolean): void { /* resolve pending */ }
  deny(requestId: string): void { /* resolve pending */ }
}
```

---

### P1-3: Auto-Summarization in Execution Loop

Crush triggers auto-summarization when context approaches ~200K tokens. Phase0's [context/builder.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts) has [compactSessionHistory()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts#478-537) ([builder.ts:483-536](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts#L483-L536)) but it's not wired into the main loop.

#### [MODIFY] [loop.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/execution/loop.ts)

Wire [needsCompaction()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts#462-477) + [compactSessionHistory()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/builder.ts#478-537) calls into the step loop, checking after each step if context needs compaction. Port from [compaction.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/execution/compaction.ts)'s existing `shouldCompact()` logic.

---

### P1-4: Session-Level Todo Tracking

Crush stores todos directly on the Session object and persists via SQLite. The `todos` tool updates them with status transitions.

#### Crush Source Pattern

From [session.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/session/session.go): `Session.Todos []Todo`

From [todos.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.go): [NewTodosTool()](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.go#36-135) — validates status transitions, tracks `justCompleted`/`justStarted`, saves to session.

#### [MODIFY] [session.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/session.ts)

Add `todos` field to session data model.

#### [NEW] `packages/core/src/agent/tools/implementations/todos.ts`

Port [todos.go](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.go) pattern: read session → update todos → save session → return status summary.

---

### P1-5: SQLite Sessions

Crush uses SQLite via `sqlc` for sessions, messages, files, and stats. Phase0 uses flat JSON files.

#### Crush Source Pattern

```
internal/db/
├── db.go (17K)           — SQLite connection + migrations
├── sessions.sql.go (5K)  — Auto-generated session queries
├── messages.sql.go (6K)  — Auto-generated message queries
├── files.sql.go (6K)     — Auto-generated file history queries
├── migrations/           — SQL migration files
└── sql/                  — Raw SQL query definitions
```

This replaces Phase0's:
- [memory/session.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/memory/session.ts) (5K, JSON files in `.phasezero/sessions/`)
- `memory/storage.ts` (16K, JSON files in `.phasezero/memory/`)

#### What to Change

Use `better-sqlite3` (synchronous SQLite for Node.js) to create a database service. Start with sessions and messages; expand to file history and stats.

#### [NEW] `packages/core/src/db/` directory

```
packages/core/src/db/
├── database.ts     — Connection + migration runner
├── sessions.ts     — Session CRUD with todo support
├── messages.ts     — Message storage with typed parts
└── migrations/     — SQL migration files
```

---

### P2-1: Additional Hook Events

Phase0 has 5 events. Crush's architecture doc lists additional events that production agents need.

#### [MODIFY] [hooks.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/hooks/hooks.ts)

Add: `UserPromptSubmit`, `PreCompact`, `PostCompact`, `PermissionRequest`, `SubAgentSpawn`.

---

### P2-2: Tool Documentation Files

Each tool needs a `.md` description file for system prompt injection, matching Crush's pattern (e.g., [bash.tpl](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/bash.tpl), [todos.md](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/crush-main/internal/agent/tools/todos.md)).

#### [NEW] `packages/core/src/agent/tools/descriptions/` directory

One `.md` per tool with XML-structured usage guidance (`<when_to_use>`, `<when_not_to_use>`, `<examples>`).

---

### P2-3: Git Status Injection

Crush injects git status into the system prompt via `{{.GitStatus}}`. Phase0 has no git integration.

#### [MODIFY] [system.ts](file:///c:/Users/UdayK/Downloads/phase0-core-superagent/packages/core/src/agent/context/system.ts)

Add `gitStatus()` helper that runs `git status --short` and injects result into system prompt via `<env>` block.

---

### P2-4: LSP Integration

Crush has a full LSP manager (`internal/lsp/manager.go`, 9K) for diagnostics. Phase0 has none.

#### [NEW] `packages/core/src/lsp/` directory

Port Crush's LSP client pattern for TypeScript/JavaScript language servers. Start with diagnostics only.

---

## Verification Plan

### Automated Tests

1. **Tool implementations**: Unit test each tool (bash blocks banned commands, file_edit validates exact matches, grep returns formatted results)
2. **Memory flow**: Test `writeShortTerm()` → `compressShortToLong()` → `readLongTerm()` pipeline
3. **System prompt rendering**: Verify template produces valid XML-structured prompt with all runtime variables
4. **Skills injection**: Verify `<available_skills>` XML block appears in rendered prompt when skills exist
5. **Permission service**: Test `request()` → `grant()`/`deny()` flow with EventEmitter
6. **Hook execution**: Test `PreToolUse` blocking hook prevents tool execution
7. **Loop detection**: Test that repeated tool call signatures trigger detection

### Manual Verification

1. **End-to-end agent run**: Run a multi-step task (e.g., "find files matching X in src/ and add error handling") and verify the agent uses bash/grep/edit tools
2. **Memory persistence**: Run task → verify short-term.json has entries → verify long-term.json gets compressed entries
3. **Session continuity**: Start session → make changes → resume session → verify history loaded
