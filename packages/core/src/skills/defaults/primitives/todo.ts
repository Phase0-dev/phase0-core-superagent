/**
 * Todo Write Skill — Session-persisted task tracking.
 *
 * Ported from Crush's internal/agent/tools/todos.go (135 lines):
 *   - Structured todo items with pending/in_progress/completed states
 *   - Status transition tracking (justCompleted, justStarted)
 *   - Active form for UI display during execution
 *   - Session-persistent storage via .phasezero/todo.json
 *   - Description from todos.md with XML-structured usage guidance
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import fs from "node:fs/promises";
import path from "node:path";

// ─── Types (from todos.go:17-34) ─────────────────────────────────────────────

type TodoStatus = "pending" | "in_progress" | "completed";

interface TodoItem {
    content: string;       // What needs to be done (imperative form)
    status: TodoStatus;
    active_form: string;   // Present continuous form (e.g., "Running tests")
}

interface TodoStore {
    version: number;
    todos: TodoItem[];
    updatedAt: string;
}

const VALID_STATUSES = new Set<TodoStatus>(["pending", "in_progress", "completed"]);

function todoPath(projectRoot: string): string {
    return path.join(projectRoot, ".phasezero", "todo.json");
}

async function readTodos(projectRoot: string): Promise<TodoStore> {
    try {
        const raw = await fs.readFile(todoPath(projectRoot), "utf-8");
        const parsed = JSON.parse(raw) as TodoStore;
        if (parsed?.todos && Array.isArray(parsed.todos)) {
            return parsed;
        }
    } catch { /* file doesn't exist yet */ }
    return { version: 1, todos: [], updatedAt: new Date().toISOString() };
}

async function writeTodos(projectRoot: string, store: TodoStore): Promise<void> {
    const fp = todoPath(projectRoot);
    await fs.mkdir(path.dirname(fp), { recursive: true });
    store.updatedAt = new Date().toISOString();
    await fs.writeFile(fp, JSON.stringify(store, null, 2), "utf-8");
}

// ─── Skill Class (from todos.go:36-134) ──────────────────────────────────────

export class TodoWriteSkill extends Skill {
    get id() { return "todo_write"; }
    get name() { return "Todo List Writer"; }
    get description() {
        return `Create and manage a structured task list for tracking progress on complex, multi-step coding tasks.

<when_to_use>
Use this tool proactively in these scenarios:
- Complex multi-step tasks requiring 3+ distinct steps or actions
- Non-trivial tasks requiring careful planning or multiple operations
- User explicitly requests todo list management
- User provides multiple tasks (numbered or comma-separated list)
- After receiving new instructions to capture requirements
- When starting work on a task (mark as in_progress BEFORE beginning)
- After completing a task (mark completed and add new follow-up tasks)
</when_to_use>

<when_not_to_use>
Skip this tool when:
- Single, straightforward task
- Trivial task with no organizational benefit
- Task completable in less than 3 trivial steps
- Purely conversational or informational request
</when_not_to_use>

<task_states>
- **pending**: Task not yet started
- **in_progress**: Currently working on (limit to ONE task at a time)
- **completed**: Task finished successfully

Each task requires two forms:
- **content**: Imperative form describing what to do (e.g., "Run tests")
- **active_form**: Present continuous form shown during execution (e.g., "Running tests")
</task_states>

<task_management>
- Update task status in real-time as you work
- Mark tasks complete IMMEDIATELY after finishing (don't batch completions)
- Exactly ONE task must be in_progress at any time
- Complete current tasks before starting new ones
- Remove tasks that are no longer relevant from the list entirely
</task_management>

<output_behavior>
NEVER print or list todos in your response text. The user sees the todo list in real-time in the UI.
</output_behavior>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                todos: {
                    type: "array",
                    description: "The complete updated todo list",
                    items: {
                        type: "object",
                        properties: {
                            content: {
                                type: "string",
                                description: "What needs to be done (imperative form)",
                            },
                            status: {
                                type: "string",
                                description: "Task status: pending, in_progress, or completed",
                                enum: ["pending", "in_progress", "completed"],
                            },
                            active_form: {
                                type: "string",
                                description: "Present continuous form (e.g., 'Running tests')",
                            },
                        },
                    },
                },
            },
            required: ["todos"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const rawTodos = options?.todos;
            if (!rawTodos || !Array.isArray(rawTodos)) {
                return { ok: false, error: "todos array is required" };
            }

            // ── Load current state (todos.go:47-55) ──
            const store = await readTodos(projectRoot);
            const isNew = store.todos.length === 0;

            // Build old status map for transition tracking
            const oldStatusByContent = new Map<string, TodoStatus>();
            for (const todo of store.todos) {
                oldStatusByContent.set(todo.content, todo.status);
            }

            // ── Validate and build new list (todos.go:57-96) ──
            const newTodos: TodoItem[] = [];
            const justCompleted: string[] = [];
            let justStarted = "";
            let completedCount = 0;
            let pendingCount = 0;
            let inProgressCount = 0;

            for (const item of rawTodos as any[]) {
                const status = item.status as TodoStatus;
                if (!VALID_STATUSES.has(status)) {
                    return {
                        ok: false,
                        error: `Invalid status "${status}" for todo "${item.content}". Use: pending, in_progress, or completed.`,
                    };
                }

                newTodos.push({
                    content: String(item.content || ""),
                    status,
                    active_form: String(item.active_form || ""),
                });

                const oldStatus = oldStatusByContent.get(item.content);

                if (status === "completed") {
                    completedCount++;
                    if (oldStatus && oldStatus !== "completed") {
                        justCompleted.push(item.content);
                    }
                } else if (status === "in_progress") {
                    inProgressCount++;
                    if (!oldStatus || oldStatus !== "in_progress") {
                        justStarted = item.active_form || item.content;
                    }
                } else {
                    pendingCount++;
                }
            }

            // ── Persist (todos.go:98-102) ──
            store.todos = newTodos;
            await writeTodos(projectRoot, store);

            // ── Response (todos.go:104-133) ──
            let response = "Todo list updated successfully.\n\n";
            response += `Status: ${pendingCount} pending, ${inProgressCount} in progress, ${completedCount} completed\n`;

            if (justCompleted.length > 0) {
                response += `Just completed: ${justCompleted.join(", ")}\n`;
            }
            if (justStarted) {
                response += `Now working on: ${justStarted}\n`;
            }

            response += "Todos have been modified successfully. Ensure that you continue to use the todo list to track your progress. Please proceed with the current tasks if applicable.";

            return {
                ok: true,
                output: response,
                usage: { durationMs: Date.now() - start, tokens: 30 },
            };
        } catch (err) {
            return {
                ok: false,
                error: `TodoWrite failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
