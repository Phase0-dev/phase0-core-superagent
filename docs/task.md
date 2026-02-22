# Phase0 Production-Level Overhaul — Task Tracker

## Phase 1: Planning & Audit
- [x] Deep-dive Crush `internal/agent/` — agent.go, coordinator.go, templates
- [x] Deep-dive Crush `internal/agent/tools/` — bash, edit, todos, view, grep, agent_tool
- [x] Deep-dive Crush `internal/skills/` — SKILL.md parsing, discovery, XML prompt injection
- [x] Deep-dive Crush `internal/session/` — SQLite sessions, todos, pubsub
- [x] Deep-dive Crush `internal/permission/` — allowlists, persistent grants, pubsub
- [x] Deep-dive Crush `internal/config/` — load.go, config.go, context file discovery
- [x] Deep-dive Crush `internal/pubsub/` — typed generic event broker
- [x] Deep-dive Crush `internal/csync/` — thread-safe primitives
- [x] Deep-dive Crush `internal/message/` — typed message parts, SQLite storage
- [x] Deep-dive Crush `internal/history/` — versioned file snapshots
- [x] Deep-dive Crush `internal/fsext/` — directory traversal, context file lookup
- [x] Deep-dive Crush `internal/filetracker/` — SQLite file read tracking
- [x] Deep-dive Crush `internal/lsp/` — language server protocol integration
- [x] Deep-dive Phase0 `packages/core/src/agent/` — agent.ts, types.ts, registries.ts, templates.ts
- [x] Deep-dive Phase0 `packages/core/src/agent/execution/` — loop.ts, orchestrator.ts, sub-agent.ts
- [x] Deep-dive Phase0 `packages/core/src/agent/hooks/` — hooks.ts, hooks-runner.ts
- [x] Deep-dive Phase0 `packages/core/src/agent/memory/` — manager.ts, storage.ts, vector-store.ts
- [x] Deep-dive Phase0 `packages/core/src/agent/tools/` — executor.ts, decider.ts, registry.ts
- [x] Deep-dive Phase0 `packages/core/src/agent/context/` — builder.ts, pruner.ts
- [x] Deep-dive Phase0 `packages/core/src/agent/policy/` — engine.ts, loops.ts, circuit.ts, permissions.ts
- [x] Write architectural audit document
- [x] Write implementation plan with exact Crush references

## Phase 2: Implementation (pending plan approval)
- [x] P0-1: Build real tool implementations (bash, file_read, file_write, file_edit, grep, glob, ls, todos)
- [ ] P0-2: Fix memory system — simplify to file-based injection, fix short/long-term flow
- [ ] P0-3: Add system prompt template engine with runtime context injection
- [ ] P1-1: Wire skills discovery into prompt injection as `<available_skills>` XML
- [ ] P1-2: Add pubsub EventEmitter for interactive permissions
- [ ] P1-3: Add auto-summarization to execution loop
- [ ] P1-4: Add session-level todo tracking
- [ ] P1-5: Migrate sessions to SQLite (better-sqlite3)
- [ ] P2-1: Add missing hook events (UserPromptSubmit, PreCompact, etc.)
- [ ] P2-2: Add tool documentation .md files
- [ ] P2-3: Add git status injection into system prompt
- [ ] P2-4: Add LSP integration for diagnostics

## Phase 3: Structural Restructuring
- [x] S1: Extract standalone service modules (pubsub, permission, session, message)
- [x] S2: Split tools into per-tool directories with .md descriptions
- [x] S3: Replace templates.ts with file-based skill/tool loading (1,182→280 lines)
- [ ] S4: Add database layer (better-sqlite3)
- [x] S5: Extract utils (fsext, pathext, stringext, format)
- [ ] S6: Clean up skills (remove infrastructure, keep only SKILL.md discovery)
- [ ] S7: Separate agent core from shell execution
