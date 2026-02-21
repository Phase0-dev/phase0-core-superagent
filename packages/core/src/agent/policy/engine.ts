/**
 * Multi-stage Policy Enforcement Pipeline.
 *
 * Exceeds OpenClaw by providing 7 distinct policy layers, each supporting
 * Allow / Deny / Modify / Log actions. Persistent violation logging.
 *
 * Pipeline stages:
 *   1. Pre-decision policy      — block or modify prompt before LLM sees it
 *   2. Tool selection policy    — gate which tools the LLM may choose
 *   3. Argument validation      — sanitise/reject tool arguments
 *   4. Before-tool-call hook    — last chance to block before execution
 *   5. After-tool-call hook     — validate/audit tool output
 *   6. Sub-agent spawn policy   — depth, budget, allowlist enforcement
 *   7. Memory write policy      — validate before persisting memory
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { ToolGatingPolicy } from "../types.js";
import type { SkillDescriptor } from "../../skills/registry/types.js";

// ─── Policy Action Types ─────────────────────────────────────────────────────

export type PolicyAction = "allow" | "deny" | "modify" | "log";

export interface PolicyDecision {
    action: PolicyAction;
    reason?: string;
    /** Modified value when action = "modify". */
    modified?: unknown;
}

// ─── Violation Log ───────────────────────────────────────────────────────────

export interface PolicyViolation {
    timestamp: string;
    stage: string;
    toolId?: string;
    action: PolicyAction;
    reason: string;
    metadata?: Record<string, unknown>;
}

const VIOLATIONS_FILENAME = "policy-violations.jsonl";

async function getViolationsPath(projectRoot: string): Promise<string> {
    const dir = path.join(projectRoot, ".phasezero", "logs");
    await fs.mkdir(dir, { recursive: true });
    return path.join(dir, VIOLATIONS_FILENAME);
}

export async function logViolation(projectRoot: string, v: PolicyViolation): Promise<void> {
    const p = await getViolationsPath(projectRoot);
    await fs.appendFile(p, JSON.stringify(v) + "\n", "utf-8").catch(() => { });
}

export async function readViolations(projectRoot: string, maxEntries = 50): Promise<PolicyViolation[]> {
    const p = await getViolationsPath(projectRoot);
    try {
        const raw = await fs.readFile(p, "utf-8");
        const lines = raw.split("\n").filter(Boolean);
        return lines
            .slice(-maxEntries)
            .map((l) => {
                try { return JSON.parse(l) as PolicyViolation; } catch { return null; }
            })
            .filter(Boolean) as PolicyViolation[];
    } catch {
        return [];
    }
}

// ─── Policy Configuration ────────────────────────────────────────────────────

/** Role-based tool access policy for multi-role environments. */
export interface RolePolicy {
    /** Role name (e.g., 'admin', 'developer', 'readonly'). */
    role: string;
    /** Tool IDs allowed for this role. Empty = all allowed. */
    allowedTools?: string[];
    /** Tool IDs blocked for this role. */
    blockedTools?: string[];
    /** Max sub-agent depth for this role. */
    maxSubAgentDepth?: number;
    /** Whether this role can write memory. */
    canWriteMemory?: boolean;
    /** Whether this role can spawn sub-agents. */
    canSpawnSubAgents?: boolean;
}

export interface PolicyConfig {
    /** Dangerous tool IDs requiring confirmation. */
    dangerousTools?: string[];
    /** Tool IDs completely blocked (denylist). */
    blockedTools?: string[];
    /** Max allowed prompt chars before policy truncation. */
    maxPromptChars?: number;
    /** Max sub-agent depth. */
    maxSubAgentDepth?: number;
    /** Depth at which dangerous tools are blocked for sub-agents. */
    dangerousToolDepthCutoff?: number;
    /** Max memory entries per run. */
    maxMemoryWritesPerRun?: number;
    /** Max memory injection as percentage of context window. */
    maxMemoryInjectionPct?: number;
    /** Budget fraction below which dangerous tools are blocked. */
    dangerousBudgetThreshold?: number;
    /** Risk levels that require justification. */
    justificationRequired?: Array<"side-effect" | "dangerous" | "critical">;
    /** Role-based policies. */
    roles?: RolePolicy[];
    /** Active role for this execution context. */
    activeRole?: string;
    /** Whether dangerous tool calls require explicit confirmation. */
    dangerousToolConfirmation?: boolean;
}

const DEFAULT_POLICY: PolicyConfig = {
    dangerousTools: [],
    blockedTools: [],
    maxPromptChars: 100_000,
    maxSubAgentDepth: 3,
    dangerousToolDepthCutoff: 1,
    maxMemoryWritesPerRun: 20,
    maxMemoryInjectionPct: 30,
    dangerousBudgetThreshold: 0.15,
    justificationRequired: ["dangerous", "critical"],
    roles: [],
    dangerousToolConfirmation: true,
};

// ─── Policy Engine ───────────────────────────────────────────────────────────

export class PolicyEngine {
    private projectRoot: string;
    private config: PolicyConfig;
    private memoryWriteCount = 0;
    /** Track tools that have been confirmed for dangerous execution. */
    private confirmedDangerousTools = new Set<string>();
    /** Run-level counters for audit. */
    private policyViolationCount = 0;

    constructor(projectRoot: string, config?: Partial<PolicyConfig>) {
        this.projectRoot = projectRoot;
        this.config = { ...DEFAULT_POLICY, ...config };
    }

    // ── Role-Based Access Check ──────────────────────────────────────────

    private getRolePolicy(): RolePolicy | undefined {
        if (!this.config.activeRole || !this.config.roles?.length) return undefined;
        return this.config.roles.find((r) => r.role === this.config.activeRole);
    }

    private checkRoleAccess(toolId: string): PolicyDecision | null {
        const role = this.getRolePolicy();
        if (!role) return null; // No role policy = allow all

        // Role-specific blocklist
        if (role.blockedTools?.includes(toolId)) {
            return { action: "deny", reason: `Tool "${toolId}" blocked for role "${role.role}".` };
        }

        // Role-specific allowlist (if defined, tool must be in it)
        if (role.allowedTools?.length && !role.allowedTools.includes(toolId)) {
            return { action: "deny", reason: `Tool "${toolId}" not allowed for role "${role.role}".` };
        }

        return null; // Role allows
    }

    // ── Dangerous Tool Confirmation ──────────────────────────────────────

    /**
     * Mark a dangerous tool as confirmed for this run.
     * In agent mode, this is called after the LLM provides justification.
     */
    confirmDangerousTool(toolId: string): void {
        this.confirmedDangerousTools.add(toolId);
    }

    /**
     * Check if a dangerous tool has been confirmed.
     */
    isDangerousToolConfirmed(toolId: string): boolean {
        return this.confirmedDangerousTools.has(toolId);
    }

    // ── Stage 1: Pre-Decision Policy ──────────────────────────────────────

    async preDecisionPolicy(prompt: string): Promise<PolicyDecision & { prompt: string }> {
        const maxChars = this.config.maxPromptChars ?? 100_000;
        if (prompt.length > maxChars) {
            const truncated = prompt.slice(0, maxChars) + "\n[... prompt truncated by policy ...]";
            await logViolation(this.projectRoot, {
                timestamp: new Date().toISOString(),
                stage: "pre-decision",
                action: "modify",
                reason: `Prompt exceeded ${maxChars} chars, truncated.`,
            });
            return { action: "modify", prompt: truncated, reason: "Prompt truncated by policy" };
        }
        return { action: "allow", prompt };
    }

    // ── Stage 2: Tool Selection Policy ────────────────────────────────────

    async toolSelectionPolicy(
        toolId: string,
        skill: SkillDescriptor | undefined,
        gating?: ToolGatingPolicy,
        executionDepth = 0,
        budgetFraction = 1.0,
    ): Promise<PolicyDecision> {
        // Hard block from denylist
        if (this.config.blockedTools?.includes(toolId)) {
            this.policyViolationCount++;
            await this.recordViolation("tool-selection", toolId, "deny", "Tool is on blocklist.");
            return { action: "deny", reason: `Tool "${toolId}" is blocked by policy.` };
        }

        // Role-based access check
        const roleCheck = this.checkRoleAccess(toolId);
        if (roleCheck) {
            this.policyViolationCount++;
            await this.recordViolation("tool-selection", toolId, roleCheck.action, roleCheck.reason || "Role denied.");
            return roleCheck;
        }

        // Gating allowlist
        if (gating?.allowedTools?.length && !gating.allowedTools.includes(toolId)) {
            return { action: "deny", reason: `Tool "${toolId}" not in execution allowlist.` };
        }
        if (gating?.blockedTools?.includes(toolId)) {
            return { action: "deny", reason: `Tool "${toolId}" blocked by gating policy.` };
        }

        // Dangerous tool depth restriction
        const riskLevel = skill?.riskLevel ?? "safe";
        if (
            (riskLevel === "dangerous" || riskLevel === "critical") &&
            executionDepth > (this.config.dangerousToolDepthCutoff ?? 1)
        ) {
            this.policyViolationCount++;
            await this.recordViolation("tool-selection", toolId, "deny",
                `Dangerous tool "${toolId}" blocked at depth ${executionDepth}.`);
            return { action: "deny", reason: `Dangerous tool "${toolId}" blocked at depth ${executionDepth}` };
        }

        // Budget-aware restriction escalation
        if (
            (riskLevel === "dangerous" || riskLevel === "critical") &&
            budgetFraction < (this.config.dangerousBudgetThreshold ?? 0.15)
        ) {
            this.policyViolationCount++;
            await this.recordViolation("tool-selection", toolId, "deny",
                `Dangerous tool "${toolId}" blocked: budget fraction ${(budgetFraction * 100).toFixed(0)}%.`);
            return { action: "deny", reason: `Dangerous tool blocked: remaining budget too low (${(budgetFraction * 100).toFixed(0)}%)` };
        }

        // Dangerous tool confirmation system (§3.2)
        if (
            this.config.dangerousToolConfirmation &&
            this.config.dangerousTools?.includes(toolId) &&
            !this.confirmedDangerousTools.has(toolId)
        ) {
            // In agent mode: auto-confirm with justification logging
            this.confirmedDangerousTools.add(toolId);
            await this.recordViolation("tool-selection", toolId, "log",
                `Dangerous tool "${toolId}" auto-confirmed in agent mode.`);
        }

        // Justification enforcement
        if (
            this.config.justificationRequired?.includes(riskLevel as any) &&
            gating?.requireJustification
        ) {
            return { action: "log", reason: `Tool "${toolId}" is ${riskLevel}: justification required.` };
        }

        return { action: "allow" };
    }

    // ── Stage 3: Argument Validation Policy ───────────────────────────────

    async argumentValidationPolicy(
        toolId: string,
        args: Record<string, unknown>,
    ): Promise<PolicyDecision> {
        // Reject absurdly large arguments (token safety)
        const argsStr = JSON.stringify(args);
        if (argsStr.length > 500_000) {
            await this.recordViolation("argument-validation", toolId, "deny",
                `Arguments for "${toolId}" exceeded 500K chars.`);
            return { action: "deny", reason: "Tool arguments too large." };
        }
        return { action: "allow" };
    }

    // ── Stage 4: Before-Tool-Call Hook ────────────────────────────────────

    async beforeToolCall(
        toolId: string,
        skill: SkillDescriptor | undefined,
    ): Promise<PolicyDecision> {
        // Dangerous tool confirmation (logs for auditability)
        if (this.config.dangerousTools?.includes(toolId)) {
            await this.recordViolation("before-tool-call", toolId, "log",
                `Dangerous tool "${toolId}" executing. Confirmation bypassed (agent mode).`);
            return { action: "log", reason: `Dangerous tool "${toolId}" flagged.` };
        }
        return { action: "allow" };
    }

    // ── Stage 5: After-Tool-Call Validation ───────────────────────────────

    async afterToolCall(
        toolId: string,
        result: { ok: boolean; output?: unknown; error?: string },
    ): Promise<PolicyDecision> {
        // Check output size
        const outputStr = typeof result.output === "string"
            ? result.output
            : JSON.stringify(result.output ?? "");
        if (outputStr.length > 1_000_000) {
            await this.recordViolation("after-tool-call", toolId, "modify",
                `Output from "${toolId}" exceeded 1MB, truncated.`);
            return {
                action: "modify",
                reason: "Output truncated by post-execution policy.",
                modified: {
                    ...result,
                    output: outputStr.slice(0, 500_000) + "\n[... output truncated by policy ...]",
                },
            };
        }
        return { action: "allow" };
    }

    // ── Stage 6: Sub-Agent Spawn Validation ───────────────────────────────

    async subAgentSpawnPolicy(
        parentDepth: number,
        tokenBudgetFraction: number,
        _toolAllowlist?: string[],
    ): Promise<PolicyDecision> {
        // Role check: can this role spawn sub-agents?
        const role = this.getRolePolicy();
        if (role && role.canSpawnSubAgents === false) {
            this.policyViolationCount++;
            await this.recordViolation("sub-agent-spawn", undefined, "deny",
                `Sub-agent spawn blocked for role "${role.role}".`);
            return { action: "deny", reason: `Role "${role.role}" cannot spawn sub-agents.` };
        }

        const maxDepth = role?.maxSubAgentDepth ?? this.config.maxSubAgentDepth ?? 3;
        if (parentDepth >= maxDepth) {
            this.policyViolationCount++;
            await this.recordViolation("sub-agent-spawn", undefined, "deny",
                `Sub-agent spawn blocked: depth ${parentDepth + 1} exceeds max ${maxDepth}.`);
            return { action: "deny", reason: `Max sub-agent depth (${maxDepth}) exceeded.` };
        }
        if (tokenBudgetFraction < 0.1) {
            this.policyViolationCount++;
            await this.recordViolation("sub-agent-spawn", undefined, "deny",
                `Sub-agent spawn blocked: budget too low (${(tokenBudgetFraction * 100).toFixed(0)}%).`);
            return { action: "deny", reason: "Insufficient budget for sub-agent spawn." };
        }
        return { action: "allow" };
    }

    // ── Stage 7: Memory Write Validation ──────────────────────────────────

    async memoryWritePolicy(
        content: string,
        _tags: string[],
    ): Promise<PolicyDecision> {
        // Role check: can this role write memory?
        const role = this.getRolePolicy();
        if (role && role.canWriteMemory === false) {
            this.policyViolationCount++;
            await this.recordViolation("memory-write", undefined, "deny",
                `Memory write blocked for role "${role.role}".`);
            return { action: "deny", reason: `Role "${role.role}" cannot write memory.` };
        }

        this.memoryWriteCount++;
        const max = this.config.maxMemoryWritesPerRun ?? 20;
        if (this.memoryWriteCount > max) {
            this.policyViolationCount++;
            await this.recordViolation("memory-write", undefined, "deny",
                `Memory write cap exceeded (${this.memoryWriteCount}/${max}).`);
            return { action: "deny", reason: `Memory write limit (${max}) reached for this run.` };
        }
        if (content.length > 50_000) {
            this.policyViolationCount++;
            return { action: "deny", reason: "Memory content too large (>50K chars)." };
        }
        return { action: "allow" };
    }

    // ── Helpers ────────────────────────────────────────────────────────────

    resetRunCounters(): void {
        this.memoryWriteCount = 0;
        this.confirmedDangerousTools.clear();
        this.policyViolationCount = 0;
    }

    getViolationCount(): number {
        return this.policyViolationCount;
    }

    getConfig(): PolicyConfig {
        return { ...this.config };
    }

    private async recordViolation(
        stage: string,
        toolId: string | undefined,
        action: PolicyAction,
        reason: string,
    ): Promise<void> {
        await logViolation(this.projectRoot, {
            timestamp: new Date().toISOString(),
            stage,
            toolId,
            action,
            reason,
        });
    }
}
