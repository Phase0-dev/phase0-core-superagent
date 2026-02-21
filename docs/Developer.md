# 🏗️ PhaseZero Developer Architecture

## 📊 System Overview
PhaseZero is a high-performance **Agentic Runtime Environment** designed for robust, autonomous software development and system administration. Unlike generic agent frameworks, PhaseZero enforces a strict **Cyber-Technical Aesthetic** and **Bounded Execution Model**, prioritizing safety, determinism, and observability over unbounded creativity.

It operates as a local-first monorepo, integrating a powerful CLI, a real-time Next.js dashboard, and a core runtime that orchestrates complex multi-step workflows through a tiered execution strategy.

---

## 🎯 Technical Capabilities

### 🧬 Declarative Skill Engine
A file-system based skill system that decouples definition from implementation. Skills are defined in Markdown (`skill.md`) for LLM consumption and JSON (`manifest.json`) for runtime validation, differing from traditional code-only tools. This allows for hot-swappable capabilities and easier LLM comprehension.

### 🛡️ Cyber-Physical Safety Matrix
Integrated **Policy Engine** that creates a bounded context for agent actions. Capabilities include:
- **Circuit Breakers**: Detecting and halting infinite loops or repetitive error states.
- **Tool Gating**: Granular permission systems preventing unauthorized system access (e.g., blocking `rm -rf` or unrestricted network calls).
- **Human-in-the-Loop**: Configurable intervention points for high-risk actions.

### 🧠 Holographic Memory Architecture
A dual-layer memory system designed for long-running contexts:
- **Short-Term (Working Set)**: ACID-compliant structured JSON storage for immediate session context and tool outputs. Maintains the "stream of consciousness."
- **Long-Term (Semantic Store)**: Vector-backed archival storage for cross-session knowledge persistence, allowing the agent to "remember" architectural decisions and user preferences.

### ⚡ Tiered Complexity Routing
An intelligent **Complexity Router** (`packages/core/src/agent/controller`) that analyzes input commands and routes them to the optimal execution tier:
- **Tier 0 (Reflex)**: Instant, zero-overhead answers (e.g., "What time is it?").
- **Tier 1 (Chain)**: Linear, deterministic tool chains for simple tasks.
- **Tier 2 (Agentic)**: Full recursive agent loop with planning, reflection, and sub-agent spawning.

---

## 🔧 Core Techniques

### 🧠 Intelligent Orchestrator
The central nervous system (`packages/core/src/agent/execution`). It bootstraps the runtime environment, validates configuration, loads plugins, and instantiates the `ExecutionLoop`. It handles life-cycle events and ensures the runtime never degrades silently—failures are structured and diagnostic.

### 💾 Context Pruning & Token Accounting
Advanced context engineering ensures the agent stays within LLM window limits. The **Token Accountant** enforces strict budgets per run, while the **Context Pruner** intelligently summarizes or discards oldest messages, preserving system instructions and critical memory.

### 🔍 Dynamic Reflection Loop
A self-correcting feedback mechanism. Post-execution, the agent evaluates its own output against the user's intent. If the result is suboptimal, it triggers a **Refinement Cycle**, potentially spawning specialized sub-agents to address specific deficits before returning the final response.

---

## 🤖 Multi-Agent Architecture

### 🎯 Execution Controller
The strategic decision maker. It receives the raw user prompt, cleanses it of conversational filler, and determines the complexity tier. It routes the request to the appropriate handler (Echo, Standard, or Chain).

### 🛠️ Tool Executor & Registry
The operational hand. It manages the `SkillRegistry`, resolving tool calls to their actual implementations—whether they are built-in TypeScript functions, local shell commands, or dynamically loaded declarative skills. It handles input validation against `zod` schemas.

### 📡 Sub-Agent Spawner
A specialized capability (`subagentSkill`) allowing the main agent to spin up isolated, ephemeral child agents. These sub-agents run in a sandboxed directory with their own memory and strict token limits, perfect for delegated tasks like "explore this documentation" or "write a test suite" without polluting the main context.

---

## 🛠️ Implementation Tools Matrix

### 🔧 Powered by PhaseZero Core
The runtime is built on a modern TypeScript stack, organized as a strict monorepo (`@phasezero/core`, `@phasezero/cli`, `@phasezero/server`).

| Component | Function | Purpose & Capabilities |
| :--- | :--- | :--- |
| **@phasezero/core** | **The Brain** | Contains the Execution Loop, Policy Engine, Memory Manager, and LLM Providers. The singular source of truth for agent logic. |
| **@phasezero/cli** | **The Interface** | Provides the Interactive Console (REPL) with "PhaseZero Identity" rendering, command history, and direct TTY control. |
| **@phasezero/server** | **The Dashboard** | A Next.js visualization layer. Connects via local API to render chat history, system metrics, and memory states in real-time. |

### 🛠️ Core Toolset
| Tool ID | Function | Usage Context |
| :--- | :--- | :--- |
| `fs_read/write` | File System | Safe reading and writing within `projectRoot`. |
| `cmd_run` | Shell Execution | Controlled execution of terminal commands. |
| `memory_recall` | Semantic Search | Retrieving knowledge from the Vector Store. |
| `browser_open` | Web Interactions | Headless browser automation for research. |

---

## 🚀 Intelligent Pipeline Flow

### 💡 Input Layer
CLI Command • Dashboard Chat • IDE Event • Cron Job

### 🎯 Routing & Analysis
**Complexity Router** analyzes intent → Assigns **Tier (0-2)**

### 🔄 Execution Loop (Tier 2)
1. **Observe**: Read Memory & Tool Outputs
2. **Think**: LLM Reasoning & Planning
3. **Policy Check**: Validate proposed actions against Safety Matrix
4. **Act**: Execute Tool / Spawn Sub-Agent
5. **Reflect**: Success? -> Finish | Failure? -> Loop/Refine

### ⚡ Output Delivery
Structured Markdown • File System Changes • Terminal Output • Dashboard Event

---

## 📦 Monorepo Structure

```
phasezero/
├── packages/
│   ├── core/           # Agent Runtime & Logic
│   │   ├── src/agent/  # Execution Loop, Controller
│   │   ├── src/memory/ # Short/Long-term Storage
│   │   └── src/skills/ # Built-in & Declarative Skills
│   │
│   ├── cli/            # Terminal Interface
│   │   ├── src/ui/     # ASCII Art & Display Logic
│   │   └── src/cmds/   # Command Implementations
│   │
│   └── server/         # Next.js Dashboard
│       ├── app/        # App Router Pages
│       └── components/ # UI Components (Shadcn/UI)
├── tsconfig.base.json  # Shared Compiler Settings
└── package.json        # Workspace Configuration
```

---

## 📝 Development Strategy

### Principles
1.  **Strict Typing**: Everything is TypeScript. No `any` unless absolutely necessary.
2.  **No Magic**: Explicit dependency injection. The `RuntimeContext` is passed down, never imported globally.
3.  **Fail Fast**: Configuration errors or policy violations throw immediate, descriptive errors during bootstrap.

### Adding Features
1.  **New Skill**: Add to `packages/core/src/skills/definitions`. Use `manifest.json` for schema.
2.  **New Command**: Register in `packages/cli/src/program/build.ts` and implement in `src/program/commands`.
3.  **Dashboard Widget**: Add component to `packages/server/components` and update `app/page.tsx`.

---

_PhaseZero Engineering_
