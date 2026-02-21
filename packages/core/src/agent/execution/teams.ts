/**
 * Agent Teams — Phase 6 (Future Stub).
 *
 * Agent Teams enable parallel peer-process execution for multi-session
 * parallelism. Each teammate is an independent agent process that shares
 * a task board with the primary agent.
 *
 * Architecture (planned):
 *   - Primary agent spawns teammates via `spawnTeammate()`
 *   - Teammates share a `TaskBoard` for coordination (claim/complete tasks)
 *   - Each teammate has its own RuntimeContext (isolated token budget, memory)
 *   - Shared circuit breaker prevents global meltdown
 *   - Results merge back via `collectTeamResults()`
 *
 * This file contains interface definitions only. Implementation is deferred.
 */

// ─── Task Board ──────────────────────────────────────────────────────────────

/** A task on the shared board. */
export interface TeamTask {
    id: string;
    title: string;
    description: string;
    status: "pending" | "claimed" | "in-progress" | "done" | "failed";
    assignee?: string;
    /** Priority (lower is higher). */
    priority: number;
    /** Dependencies: task IDs that must complete first. */
    dependsOn?: string[];
    /** Result payload when done. */
    result?: unknown;
    /** Error message if failed. */
    error?: string;
    createdAt: string;
    updatedAt?: string;
}

/** Shared coordination surface for agent teams. */
export interface TaskBoard {
    /** All tasks on the board. */
    tasks: TeamTask[];
    /** Add a new task. */
    addTask(task: Omit<TeamTask, "id" | "createdAt" | "status">): TeamTask;
    /** Claim the next available task for a teammate. */
    claimNext(agentId: string): TeamTask | null;
    /** Mark a task as complete with result. */
    complete(taskId: string, result: unknown): void;
    /** Mark a task as failed. */
    fail(taskId: string, error: string): void;
    /** Get all completed results. */
    getResults(): Array<{ taskId: string; result: unknown }>;
}

// ─── Team Configuration ──────────────────────────────────────────────────────

export interface TeamConfig {
    /** Maximum number of concurrent teammates. */
    maxTeammates: number;
    /** Token budget per teammate (carved from parent). */
    tokenBudgetPerTeammate: number;
    /** Whether teammates share memory scope. */
    sharedMemory: boolean;
    /** Maximum wall-clock time for the team session. */
    teamTimeoutMs: number;
    /** Strategy for task assignment. */
    assignmentStrategy: "round-robin" | "priority" | "capability-match";
}

/** Default team configuration. */
export const DEFAULT_TEAM_CONFIG: TeamConfig = {
    maxTeammates: 3,
    tokenBudgetPerTeammate: 50_000,
    sharedMemory: false,
    teamTimeoutMs: 300_000, // 5 minutes
    assignmentStrategy: "priority",
};

// ─── Teammate ────────────────────────────────────────────────────────────────

export interface Teammate {
    id: string;
    /** Agent name/role. */
    name: string;
    /** Current status. */
    status: "idle" | "working" | "done" | "error";
    /** Task currently being worked on. */
    currentTaskId?: string;
    /** Total tokens used by this teammate. */
    tokensUsed: number;
    /** Results produced by this teammate. */
    results: unknown[];
}

// ─── Agent Team ──────────────────────────────────────────────────────────────

export interface AgentTeam {
    /** Team ID. */
    id: string;
    /** Primary agent ID. */
    primaryAgentId: string;
    /** Active teammates. */
    teammates: Teammate[];
    /** Shared task board. */
    taskBoard: TaskBoard;
    /** Team configuration. */
    config: TeamConfig;
    /** Team status. */
    status: "active" | "completed" | "failed" | "cancelled";
}

// ─── Stubs ───────────────────────────────────────────────────────────────────

/**
 * Spawn a new teammate in the team.
 * @stub Not implemented — returns error.
 */
export async function spawnTeammate(
    _team: AgentTeam,
    _name: string,
    _role?: string,
): Promise<Teammate> {
    throw new Error(
        "[AgentTeams] Not implemented. Agent Teams is a planned feature for a future release.",
    );
}

/**
 * Collect results from all teammates.
 * @stub Not implemented — returns error.
 */
export async function collectTeamResults(
    _team: AgentTeam,
): Promise<Array<{ taskId: string; result: unknown }>> {
    throw new Error(
        "[AgentTeams] Not implemented. Agent Teams is a planned feature for a future release.",
    );
}
