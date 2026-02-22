# Phase0 vs Crush — Full Architectural Structure Audit

> [!CAUTION]
> **Core finding**: Phase0's architecture is structurally wrong. Not because the features are missing — but because the entire *code organization* reinvents abstractions into monolithic files instead of following production-proven separation patterns. This produces code that **appears complete** but is **fragile, untestable, and unextensible** at scale.

---

## 1. The Numbers Tell the Story

| Metric | Crush | Phase0 | Gap |
|--------|-------|--------|-----|
| Source files | **262 .go** + 26 .md + 5 .tpl + 12 .sql | **94 .ts** | 3:1 ratio |
| Directories | **55+** (under `internal/`) | **18** (under `core/src/`) | 3:1 ratio |
| Avg lines per file | **~150** (focused modules) | **~400+** (monoliths) | 2.7x larger |
| Files > 500 lines | ~15 (coordinator, agent) | **12+** (templates, builder, system, executor…) | Everywhere |
| Standalone services | **12** (pubsub, session, message, permission, history, filetracker, shell, lsp, skills, config, db, projects) | **0** (everything coupled to agent) | Fundamental |

> Phase0 has **fewer files that are individually larger** — this is the anti-pattern. Production systems have **many small files with clear boundaries**.

---

## 2. How Crush Organizes Code — The Module Map

Crush's `internal/` directory contains **self-contained service modules**, each with its own types, logic, and tests. Nothing leaks between modules except through explicit interfaces:

```
internal/
├── agent/                    # Agent core (the TAOR loop)
│   ├── agent.go              # 1159 lines — the loop itself
│   ├── agent_tool.go         # 106 lines — sub-agent spawning
│   ├── coordinator.go        # 932 lines — multi-provider orchestration
│   ├── loop_detection.go     # 93 lines — SHA-256 repetition detection
│   ├── hyper/                # Embeddings-based search (separate concern)
│   ├── prompt/               # System prompt building (separate concern)
│   ├── templates/            # .md.tpl prompt templates (separate files)
│   │   ├── coder.md.tpl      # 393 lines — THE system prompt
│   │   ├── compact.md.tpl    # Compaction prompt
│   │   ├── agent_tool.md     # Sub-agent description
│   │   ├── summary.md        # Summary format
│   │   └── system_prompt.md  # Core identity
│   ├── tools/                # 16+ tool implementations (each: .go + .md/.tpl)
│   │   ├── bash.go + bash.tpl
│   │   ├── view.go + view.md       
│   │   ├── edit.go + edit.md
│   │   ├── write.go + write.md
│   │   ├── grep.go + grep.md
│   │   ├── glob.go + glob.md
│   │   ├── ls.go + ls.md
│   │   ├── todos.go + todos.md
│   │   ├── notebook.go       # Jupyter support
│   │   └── ... (16+ total)
│   └── testdata/             # Test fixtures
│
├── pubsub/                   # STANDALONE typed event broker
│   ├── broker.go             # 112 lines — generic Broker[T]
│   └── events.go             # 29 lines — event types
│
├── session/                  # STANDALONE session service
│   └── session.go            # 283 lines — SQLite CRUD + todos + pubsub
│
├── message/                  # STANDALONE message service
│   └── message.go            # 329 lines — typed message parts + SQLite
│
├── permission/               # STANDALONE permission service
│   └── permission.go         # 248 lines — allowlists + pubsub + grants
│
├── history/                  # STANDALONE file versioning
│   └── file.go               # 218 lines — transactional file snapshots
│
├── filetracker/              # STANDALONE file access tracking
│   └── service.go            # 94 lines — SQLite read tracking
│
├── skills/                   # STANDALONE skill discovery
│   └── skills.go             # 184 lines — SKILL.md parsing + XML gen
│
├── config/                   # STANDALONE config loading
│   ├── config.go             # 894 lines — types + defaults
│   ├── load.go               # 791 lines — recursive config discovery
│   └── init.go               # 127 lines — initialization checks
│
├── db/                       # STANDALONE database layer
│   ├── db.go                 # Connection + migrations runner
│   ├── sessions.sql.go       # Auto-generated session queries
│   ├── messages.sql.go       # Auto-generated message queries
│   ├── files.sql.go          # Auto-generated file history queries
│   ├── migrations/           # SQL migration files
│   └── sql/                  # Raw SQL query definitions
│
├── shell/                    # STANDALONE shell execution
│   └── shell.go              # Process management, backgrounding
│
├── lsp/                      # STANDALONE language server protocol
│   ├── manager.go            # 9K — multi-server management
│   └── util/                 # LSP utilities
│
├── csync/                    # STANDALONE concurrency primitives
│   ├── value.go              # Thread-safe value wrapper
│   ├── slice.go              # Thread-safe slice
│   └── map.go                # Thread-safe map
│
├── fsext/                    # STANDALONE filesystem extensions
│   └── lookup.go             # 142 lines — directory traversal
│
├── diff/                     # STANDALONE diff computation
├── env/                      # STANDALONE environment detection
├── event/                    # STANDALONE event types
├── format/                   # STANDALONE output formatting
├── filepathext/              # STANDALONE path utilities
├── stringext/                # STANDALONE string utilities
├── home/                     # STANDALONE home directory resolution
├── ansiext/                  # STANDALONE ANSI handling
├── oauth/                    # STANDALONE OAuth flows
│   ├── copilot/              # GitHub Copilot auth
│   └── hyper/                # Custom auth
├── projects/                 # STANDALONE project management
├── ui/                       # STANDALONE UI components
│   ├── anim/                 # Animations
│   ├── attachments/          # File attachments
│   ├── chat/                 # Chat rendering
│   ├── common/               # Shared UI utilities
│   ├── completions/          # Tab completion
│   ├── dialog/               # Modal dialogs
│   ├── diffview/             # Diff display
│   ├── image/                # Image handling
│   ├── list/                 # List rendering
│   └── logo/                 # Brand assets
│
├── app/                      # Application lifecycle
├── cmd/                      # CLI commands
│   └── stats/                # Usage statistics
├── commands/                 # Command registry
└── log/                      # Structured logging
```

**Key pattern**: Every module defines its own **interface** (e.g., `permission.Service`, `session.Service`, `message.Service`) and is injected into consumers via dependency injection. The agent depends on `permission.Service` — not on the implementation. This is why you can test the agent without a real database or permission system.

---

## 3. How Phase0 Organizes Code — The Monolith Map

Phase0's `packages/core/src/` crams everything into a flat hierarchy of large files:

```
packages/core/src/
├── agent/                    # EVERYTHING agent-related crammed here
│   ├── agent.ts              # Agent class (moderate)
│   ├── types.ts              # ALL agent types in one file
│   ├── registries.ts         # Tool/skill/hook registries in one file  
│   ├── templates.ts          # 1,182 lines! static system prompt strings
│   ├── context/              # Context building
│   │   ├── builder.ts        # 537 lines — does TOO MUCH (config, memory, tools, compaction)
│   │   ├── pruner.ts         # Context pruning
│   │   └── system.ts         # System prompt assembly
│   ├── controller/           # Controller pattern
│   │   ├── base.ts           
│   │   └── tiers/            # Tiered controllers
│   ├── execution/            # Execution loop
│   │   ├── loop.ts           # Main TAOR loop
│   │   ├── orchestrator.ts   # 404 lines — step orchestration
│   │   ├── sub-agent.ts      # Sub-agent spawning
│   │   └── compaction.ts     # Context compaction
│   ├── hooks/                # Hook system
│   │   ├── hooks.ts          # Hook definitions
│   │   └── hooks-runner.ts   # Hook execution
│   ├── integrations/         # External integrations
│   │   └── github/           
│   ├── memory/               # Memory system
│   │   ├── manager.ts        # 386 lines — vector+keyword search
│   │   ├── storage.ts        # 435 lines — JSON file persistence
│   │   ├── vector-store.ts   # 255 lines — embedding storage
│   │   └── session.ts        # Session management (JSON files)
│   ├── monitoring/           # Monitoring
│   ├── policy/               # Policy engine
│   │   ├── engine.ts         # Policy evaluation
│   │   ├── loops.ts          # Loop detection
│   │   ├── circuit.ts        # Circuit breaker
│   │   └── permissions.ts    # Permission checking
│   └── tools/                # Tool execution framework
│       ├── executor.ts       # 507 lines — does validation, timeouts, retries, gating, logging
│       ├── decider.ts        # Tool selection logic
│       └── registry.ts       # Tool registry
├── config/                   # Config loading (small)
├── llm/                      # LLM provider abstraction
└── skills/                   # Skill registry
    ├── registry/             # Registration types
    │   ├── base.ts           # Base skill class
    │   ├── types.ts          # Skill types
    │   ├── loader.ts         # Skill loading
    │   └── plugins.ts        # Plugin system
    └── defaults/             # Default skills
        ├── system.ts         # 391 lines — 3 system skills
        ├── session.ts        # 14K — session management skills
        ├── memory.ts         # Memory management skills
        ├── agent.ts          # Agent management skills
        ├── code.ts           # Code generation skills
        ├── docs.ts           # Documentation skills
        ├── github.ts         # GitHub skills
        └── primitives/       # Capability primitives (the tools we just upgraded)
```

---

## 4. The 7 Structural Anti-Patterns in Phase0

### Anti-Pattern 1: God Files

| Phase0 God File | Lines | What It Does |
|-----------------|-------|--------------|
| `templates.ts` | 1,182 | ALL prompt templates as static string constants |
| `builder.ts` | 537 | Config loading + memory injection + tool loading + compaction |
| `executor.ts` | 507 | Schema validation + timeouts + retries + gating + logging |
| `storage.ts` | 435 | Short-term + long-term + compression + atomic writes |
| `orchestrator.ts` | 404 | Step execution + tool calling + response handling |
| `session.ts` (defaults) | 14,691 | Session management "skills" (actually infrastructure!) |
| `system.ts` (defaults) | 16,469 | System monitoring "skills" |

**Crush's equivalent**: Each of these concerns is a **separate module** in its own directory. `templates.ts` → `templates/` directory with individual `.md.tpl` files. `executor.ts` → the validation, retry, and logging concerns are separate utilities. `session.ts` → `session/session.go` (283 lines) as a standalone service.

### Anti-Pattern 2: No Service Interfaces

Crush defines clean interfaces that decouple modules:

```go
// permission/permission.go
type Service interface {
    Request(ctx, req) (bool, error)
    Grant(ctx, id string) error
    Deny(ctx, id string) error
}

// session/session.go  
type Service interface {
    Create(ctx, params) (Session, error)
    Get(ctx, id) (Session, error)
    UpdateTodos(ctx, id, todos) error
}

// message/message.go
type Service interface {
    Create(ctx, sessionID, params) (Message, error)
    List(ctx, sessionID) ([]Message, error)
}
```

**Phase0 has zero service interfaces.** Everything is directly imported. `builder.ts` directly imports `storage.ts` which directly imports `vector-store.ts`. When the vector store breaks, the entire memory system fails — there's no interface boundary to fallback on.

### Anti-Pattern 3: Infrastructure Disguised as Skills

Phase0 puts **core infrastructure** inside the skills system:

| Phase0 "Skill" | Actually Is |
|-----------------|-------------|
| `session.ts` (14K) | Session CRUD, history management, session lifecycle |
| `system.ts` (16K) | Runtime health checks, token tracking, execution traces |
| `memory.ts` (4K) | Memory CRUD operations |
| `agent.ts` (5K) | Agent status, sub-agent management |

**Crush's approach**: These are **services**, not skills. `session/session.go` is a service. `message/message.go` is a service. Skill files contain **only prompt-injectable SKILL.md** content — they're declarative instruction bundles, not runtime infrastructure.

### Anti-Pattern 4: No Database Layer

Crush has a dedicated `db/` module:
```
internal/db/
├── db.go             # Connection pooling, migrations
├── sessions.sql.go   # Auto-generated from SQL
├── messages.sql.go   # Auto-generated from SQL  
├── files.sql.go      # Auto-generated from SQL
├── todos.sql.go      # Auto-generated from SQL
├── migrations/       # Version-controlled schema
└── sql/              # Raw SQL queries (input to sqlc)
```

Phase0 uses **JSON files** scattered across `memory/storage.ts` and `memory/session.ts`. This works for demos but fails at scale — no transactions, no concurrent access safety, no migrations, no query optimization.

### Anti-Pattern 5: Flat Prompt Engineering

Crush structures prompts as **XML-tagged template files** with runtime variable injection:

```
<!-- coder.md.tpl — 393 lines -->
<critical_rules>
Never hallucinate file paths. Always verify with glob/grep.
</critical_rules>

<workflow>
1. Understand the codebase BEFORE making changes
2. Plan your approach if the task requires 3+ steps
3. Implement changes file by file
</workflow>

<memory>
{{range .ContextFiles}}
<file path="{{.Path}}">{{.Content}}</file>
{{end}}
</memory>

Working directory: {{.WorkingDir}}
Platform: {{.Platform}}
```

Phase0's `templates.ts` is 1,182 lines of **hardcoded string constants** — no templates, no variables, no conditional sections. The runtime context (working directory, platform, git status, available skills) is never injected.

### Anti-Pattern 6: No Event System

Crush uses a generic `pubsub.Broker[T]` for:
- Permission requests/responses
- Session state changes  
- Message create/update/delete
- File history changes
- UI synchronization

Phase0 uses Node.js `EventEmitter` in a few places but has no typed, structured event system. Hook events are defined but limited to 5 (vs the 10+ lifecycle events Crush handles).

### Anti-Pattern 7: No Separation Between Agent Core and Shell

Crush separates:
- `agent/agent.go` — the TAOR loop (pure logic)
- `shell/shell.go` — process management (OS interaction)
- `agent/tools/bash.go` — command validation (security policy)

Phase0 mixes these: `bash.ts` directly spawns processes, validates commands, and manages output — all in one skill class. The loop in `execution/loop.ts` directly handles tool calling, response formatting, and compaction — all mixed together.

---

## 5. What Crush Does Right — Structural Patterns to Adopt

### Pattern 1: One Module = One Service = One Interface

Every Crush service follows the same pattern:
```
module/
├── service_interface.go    # Interface definition  
├── service_impl.go         # Implementation
├── types.go                # Types used by this module
└── service_test.go         # Tests for this module
```

**TypeScript equivalent for Phase0:**
```
services/
├── permission/
│   ├── types.ts            # PermissionRequest, PermissionGrant types
│   ├── service.ts          # PermissionService interface  
│   └── permission.ts       # Implementation
├── session/
│   ├── types.ts            
│   ├── service.ts          
│   └── session.ts          
├── message/
│   ├── types.ts
│   ├── service.ts
│   └── message.ts
└── pubsub/
    ├── types.ts
    └── broker.ts
```

### Pattern 2: Tool = Implementation + Description (Separate Files)

```
tools/
├── bash/
│   ├── bash.ts             # Implementation logic
│   ├── bash.md             # LLM-facing description (injected into prompt)
│   └── bash.test.ts        # Tests
├── edit/
│   ├── edit.ts
│   ├── edit.md
│   └── edit.test.ts
└── ...
```

### Pattern 3: Templates as Files, Not Strings

```
templates/
├── system.md.hbs           # Main system prompt (handlebars template)
├── compact.md.hbs          # Compaction prompt
├── sub-agent.md.hbs        # Sub-agent system prompt
├── summary.md.hbs          # Summary format
└── partials/
    ├── memory.md.hbs       # {{> memory}} partial
    ├── skills.md.hbs       # {{> skills}} partial
    └── rules.md.hbs        # {{> rules}} partial
```

### Pattern 4: Database as Core Infrastructure

```
db/
├── database.ts             # Connection + migration runner  
├── migrations/
│   ├── 001_sessions.sql
│   ├── 002_messages.sql
│   ├── 003_files.sql
│   └── 004_todos.sql
├── queries/
│   ├── sessions.ts         # Typed query functions
│   ├── messages.ts
│   └── files.ts
└── types.ts                # Database types
```

---

## 6. Proposed Phase0 Restructuring

### Before (Current)
```
packages/core/src/
├── agent/              ← Everything mixed
│   ├── templates.ts    ← 1,182 lines of static strings
│   ├── types.ts        ← All types in one file
│   ├── registries.ts   ← All registries in one file
│   ├── context/        ← Context building + compaction + memory
│   ├── execution/      ← Loop + orchestrator + compaction
│   ├── memory/         ← Vector store + JSON files + session
│   ├── policy/         ← Engine + loops + circuit + permissions
│   └── tools/          ← Executor + decider + registry (no tools!)
├── skills/
│   ├── defaults/       ← Infrastructure disguised as skills
│   └── registry/
├── config/
└── llm/
```

### After (Crush-Aligned)
```
packages/core/src/
├── agent/                    # JUST the TAOR loop + orchestration
│   ├── agent.ts              # Agent class (slim: creates loop + injects services)
│   ├── loop.ts               # Pure TAOR loop logic
│   ├── coordinator.ts        # Multi-provider coordination
│   ├── loop-detection.ts     # SHA-256 repetition detection
│   └── sub-agent.ts          # Sub-agent spawning
│
├── tools/                    # Each tool: implementation + description + test
│   ├── bash/
│   │   ├── bash.ts
│   │   ├── bash.md
│   │   └── banned-commands.ts
│   ├── edit/
│   ├── view/
│   ├── write/
│   ├── grep/
│   ├── glob/
│   ├── ls/
│   ├── todos/
│   └── registry.ts           # Tool registration + schema validation
│
├── services/                  # Standalone service modules (Crush pattern)
│   ├── pubsub/               # Generic typed event broker
│   │   ├── broker.ts
│   │   └── types.ts
│   ├── permission/           # Permission service with pubsub
│   │   ├── service.ts
│   │   └── types.ts
│   ├── session/              # Session service
│   │   ├── service.ts
│   │   └── types.ts
│   ├── message/              # Message service with typed parts
│   │   ├── service.ts
│   │   └── types.ts
│   ├── history/              # Versioned file history
│   │   └── service.ts
│   ├── filetracker/          # File access tracking
│   │   └── service.ts
│   └── shell/                # Process management
│       └── shell.ts
│
├── templates/                 # Prompt templates as files
│   ├── system.md.hbs         # Main system prompt
│   ├── compact.md.hbs        
│   ├── engine.ts             # Template rendering logic
│   └── partials/
│       ├── memory.md.hbs
│       ├── skills.md.hbs
│       └── rules.md.hbs
│
├── skills/                    # ONLY skill discovery + SKILL.md parsing
│   ├── discovery.ts          # Filesystem walk for SKILL.md files
│   ├── parser.ts             # SKILL.md YAML frontmatter parser
│   └── xml.ts                # toPromptXML() for injection
│
├── context/                   # Context window management
│   ├── builder.ts            # Context assembly (slim)
│   ├── compaction.ts         # Auto-summarization
│   └── pruner.ts             # Token-aware pruning
│
├── memory/                    # Memory layer (simplified)
│   ├── loader.ts             # CLAUDE.md / MEMORY.md file loading
│   ├── storage.ts            # Short/long-term JSON persistence
│   └── types.ts
│
├── hooks/                     # Lifecycle hooks
│   ├── events.ts             # All hook event types
│   ├── runner.ts             # Hook execution engine
│   └── types.ts
│
├── policy/                    # Policy enforcement
│   ├── engine.ts
│   ├── circuit.ts
│   └── types.ts
│
├── db/                        # Database layer
│   ├── database.ts
│   ├── migrations/
│   └── queries/
│
├── config/                    # Config loading
│   ├── config.ts
│   ├── loader.ts
│   └── types.ts
│
├── llm/                       # LLM provider abstraction
│   ├── provider.ts
│   └── registry.ts
│
└── utils/                     # Standalone utilities (Crush's *ext pattern)
    ├── fsext.ts              # Directory traversal, lookup
    ├── pathext.ts            # Path utilities
    ├── stringext.ts          # String utilities
    └── format.ts             # Output formatting
```

---

## 7. The Fundamental Difference

| Design Philosophy | Crush | Phase0 |
|-------------------|-------|--------|
| **Services** | Each concern is a standalone module with an interface | Everything is tightly coupled via direct imports |
| **Files** | Many small files (~150 lines avg) | Few large files (~400+ lines avg) |
| **Testing** | Each module can be tested in isolation | Testing requires mocking the entire agent |
| **Tool descriptions** | Separate `.md` files injected into prompt | Hardcoded strings inside TypeScript classes |
| **Templates** | `.md.tpl` files with runtime variables | Static string constants |
| **Database** | SQLite with auto-generated queries | JSON files with no concurrency safety |
| **Events** | Typed generic `Broker[T]` pubsub | Ad-hoc EventEmitter usage |
| **Skills** | Declarative SKILL.md discovery + prompt injection | Runtime infrastructure disguised as skills |
| **Configuration** | Multi-path recursive discovery with merging | Simple JSON loading |

> [!IMPORTANT]
> **The takeaway**: Phase0 needs a structural refactoring, not just feature additions. The current architecture will continue to produce "looks complete but breaks under real use" results because the code organization prevents proper separation of concerns, testing, and extensibility.

---

## 8. Priority Order for Restructuring

1. **Extract services** — Move session, permission, and message into standalone service modules with interfaces
2. **Split tool files** — Each tool gets its own directory with implementation + `.md` description
3. **Template engine** — Replace 1,182-line `templates.ts` with `.md.hbs` template files
4. **Database layer** — Add `better-sqlite3` for sessions, messages, todos
5. **PubSub broker** — Typed event system for permission flow and UI sync  
6. **Skills cleanup** — Remove infrastructure "skills", keep only SKILL.md discovery
7. **Utils extraction** — Pull `fsext`, `pathext`, `stringext`, `format` into standalone utilities

Each step can be done incrementally without breaking existing functionality.
