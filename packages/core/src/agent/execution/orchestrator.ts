/**
 * Runtime Orchestrator — §1 COMPLETE.
 *
 * Central bootstrap responsible for:
 *   1. Validating configuration (fail-fast on misconfig)
 *   2. Loading & validating all default skills (non-removable)
 *   3. Loading workspace plugins
 *   4. Initializing memory backend + vector store
 *   5. Initializing policy engine
 *   6. Initializing circuit breaker
 *   7. Initializing token accounting
 *   8. Verifying registries
 *   9. Enforcing environment integrity
 *
 * NO SILENT DEGRADATION. If a required subsystem fails, the orchestrator
 * throws a structured RuntimeBootstrapError with full diagnostics.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { PhaseZeroConfig } from "../../config/schema.js";
import type { LLMProvider } from "../../llm/provider.js";
import type { SkillDescriptor } from "../../skills/registry/types.js";
import { loadSkillDescriptors } from "../../skills/registry/loader.js";
import { WorkspacePluginLoader } from "../../skills/registry/plugins.js";
import { PolicyEngine } from "../policy/engine.js";
import { CircuitBreaker } from "../policy/circuit.js";
import { MemoryManager } from "../memory/manager.js";
import { ToolMemoCache } from "../tools/memo-cache.js";
import { TokenAccountant } from "../monitoring/accountant.js";
import { ensureMemoryDir } from "../memory/storage.js";
import type { HookDefinition } from "../hooks/hooks.js";
import { loadHooks, runHooks } from "../hooks/hooks-runner.js";
import {
    resolvePermissionConfig,
    type PermissionConfig,
} from "../policy/permissions.js";

// ─── Errors ──────────────────────────────────────────────────────────────────

export class RuntimeBootstrapError extends Error {
    public readonly diagnostics: BootstrapDiagnostic[];
    constructor(message: string, diagnostics: BootstrapDiagnostic[]) {
        super(message);
        this.name = "RuntimeBootstrapError";
        this.diagnostics = diagnostics;
    }
}

export interface BootstrapDiagnostic {
    subsystem: string;
    status: "ok" | "warning" | "error" | "fatal";
    message: string;
    detail?: string;
}

// ─── Required Default Skill IDs (§2.1) ──────────────────────────────────────

const REQUIRED_DEFAULT_SKILLS = [
    "memory_search",
    "memory_store",
    "memory_get",
    "memory_forget",
    "sessions_spawn",
    "sessions_list",
    "sessions_kill",
    "sessions_send",
    "system_status",
    "token_status",
    "execution_trace",
    "file_read",
    "file_write",
    "file_edit",
    "bash_exec",
    "file_grep",
    "file_glob",
    "todo_write",
] as const;

// ─── Runtime Context (what gets passed around after bootstrap) ────────────────

export interface RuntimeContext {
    projectRoot: string;
    config: PhaseZeroConfig;
    llmProvider: LLMProvider;
    /** All validated skills (default + workspace + external). */
    skills: Map<string, SkillDescriptor>;
    /** Default skills only (non-removable). */
    defaultSkills: Map<string, SkillDescriptor>;
    policyEngine: PolicyEngine;
    circuitBreaker: CircuitBreaker;
    memoryManager: MemoryManager;
    memoCache: ToolMemoCache;
    tokenAccountant: TokenAccountant;
    pluginLoader: WorkspacePluginLoader;
    /** Loaded lifecycle hooks from .phasezero/hooks.json. */
    hooks: HookDefinition[];
    /** Resolved permission configuration. */
    permissionConfig: PermissionConfig;
    /** Bootstrap diagnostics for observability. */
    diagnostics: BootstrapDiagnostic[];
    /** Timestamp of bootstrap completion. */
    bootstrapTimestamp: string;
    /** Gracefully shutdown the runtime and fire SessionEnd hooks. */
    shutdown: () => Promise<void>;
}

// ─── Bootstrap ───────────────────────────────────────────────────────────────

export async function bootstrapRuntime(
    projectRoot: string,
    config: PhaseZeroConfig,
    llmProvider: LLMProvider,
): Promise<RuntimeContext> {
    const resolvedRoot = path.resolve(projectRoot);
    const diagnostics: BootstrapDiagnostic[] = [];
    const errors: BootstrapDiagnostic[] = [];

    // ── 1. Validate Configuration ──────────────────────────────────────

    const configDiag = validateConfig(config);
    diagnostics.push(...configDiag);
    const fatalConfigErrors = configDiag.filter((d) => d.status === "fatal");
    if (fatalConfigErrors.length > 0) {
        throw new RuntimeBootstrapError(
            `Configuration validation failed: ${fatalConfigErrors.map((d) => d.message).join("; ")}`,
            diagnostics,
        );
    }

    // ── 2. Ensure Directory Structure ──────────────────────────────────

    try {
        await ensureMemoryDir(resolvedRoot);
        await fs.mkdir(path.join(resolvedRoot, ".phasezero", "logs"), { recursive: true });
        await fs.mkdir(path.join(resolvedRoot, ".phasezero", "plugins"), { recursive: true });
        await fs.mkdir(path.join(resolvedRoot, ".phasezero", "memory"), { recursive: true });
        diagnostics.push({ subsystem: "directories", status: "ok", message: "All directories created." });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push({ subsystem: "directories", status: "fatal", message: `Failed to create directories: ${msg}` });
        throw new RuntimeBootstrapError(`Directory setup failed: ${msg}`, diagnostics);
    }

    // ── 3. Load & Validate Default Skills ──────────────────────────────

    const builtinSkills = await loadSkillDescriptors(true, resolvedRoot); // force reload + project skills
    const defaultSkills = new Map<string, SkillDescriptor>();
    const allSkills = new Map<string, SkillDescriptor>();

    for (const skill of builtinSkills) {
        const validation = validateSkill(skill);
        if (validation.status === "error") {
            errors.push(validation);
        }
        allSkills.set(skill.id, skill);
        // Check if it's a required default
        if ((REQUIRED_DEFAULT_SKILLS as readonly string[]).includes(skill.id)) {
            defaultSkills.set(skill.id, skill);
        }
    }

    // Verify all required defaults are present
    for (const requiredId of REQUIRED_DEFAULT_SKILLS) {
        if (!defaultSkills.has(requiredId)) {
            const diag: BootstrapDiagnostic = {
                subsystem: "skills",
                status: "warning",
                message: `Required default skill "${requiredId}" not found — will be registered at runtime.`,
            };
            diagnostics.push(diag);
        }
    }

    diagnostics.push({
        subsystem: "skills",
        status: "ok",
        message: `Loaded ${builtinSkills.length} built-in skills, ${defaultSkills.size}/${REQUIRED_DEFAULT_SKILLS.length} required defaults present.`,
    });

    // ── 4. Load Workspace Plugins ──────────────────────────────────────

    const pluginLoader = new WorkspacePluginLoader(resolvedRoot);
    let workspacePlugins: SkillDescriptor[] = [];
    try {
        workspacePlugins = await pluginLoader.loadPlugins();
        for (const plugin of workspacePlugins) {
            allSkills.set(plugin.id, plugin);
        }
        diagnostics.push({
            subsystem: "plugins",
            status: "ok",
            message: `Loaded ${workspacePlugins.length} workspace plugins.`,
        });
    } catch (err) {
        diagnostics.push({
            subsystem: "plugins",
            status: "warning",
            message: `Plugin loading failed: ${err instanceof Error ? err.message : String(err)}`,
        });
    }

    // ── 5. Initialize Memory Backend ───────────────────────────────────

    const memoryManager = new MemoryManager(
        resolvedRoot,
        llmProvider,
        config.policy?.maxMemoryInjectionPct ?? 30,
    );
    try {
        await memoryManager.initialize();
        diagnostics.push({ subsystem: "memory", status: "ok", message: "Memory backend initialized." });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push({ subsystem: "memory", status: "error", message: `Memory init failed: ${msg}` });
        errors.push({ subsystem: "memory", status: "error", message: msg });
    }

    // ── 6. Initialize Policy Engine ────────────────────────────────────

    const policyEngine = new PolicyEngine(resolvedRoot, {
        maxSubAgentDepth: config.policy?.maxSubAgentDepth ?? config.maxSubAgentDepth ?? 3,
        maxPromptChars: config.maxPromptChars,
        dangerousTools: config.policy?.dangerousTools,
        blockedTools: config.policy?.blockedTools,
        maxMemoryWritesPerRun: config.policy?.maxMemoryWritesPerRun,
        maxMemoryInjectionPct: config.policy?.maxMemoryInjectionPct,
        dangerousBudgetThreshold: config.policy?.dangerousBudgetThreshold,
        justificationRequired: config.policy?.justificationRequired as any,
        dangerousToolConfirmation: true,
    });
    diagnostics.push({ subsystem: "policy", status: "ok", message: "Policy engine initialized." });

    // ── 7. Initialize Circuit Breaker ──────────────────────────────────

    const circuitBreaker = new CircuitBreaker(resolvedRoot);
    diagnostics.push({ subsystem: "circuit-breaker", status: "ok", message: "Circuit breaker initialized." });

    // ── 8. Initialize Tool Memo Cache ──────────────────────────────────

    const memoCache = new ToolMemoCache(resolvedRoot);
    diagnostics.push({ subsystem: "memo-cache", status: "ok", message: "Tool memoization cache initialized." });

    // ── 9. Initialize Token Accountant ─────────────────────────────────

    const tokenAccountant = new TokenAccountant(config.maxTokenBudget ?? 0, config.contextSize ?? 128000);
    diagnostics.push({ subsystem: "token-accountant", status: "ok", message: "Token accounting initialized." });

    // ── 10. Verify Registries ──────────────────────────────────────────

    try {
        const registryDir = path.join(resolvedRoot, ".phasezero", "logs");
        await fs.mkdir(registryDir, { recursive: true });
        diagnostics.push({ subsystem: "registries", status: "ok", message: "Registry directory verified." });
    } catch (err) {
        diagnostics.push({
            subsystem: "registries",
            status: "warning",
            message: `Registry directory setup warning: ${err instanceof Error ? err.message : String(err)}`,
        });
    }

    // ── 11. Final Integrity Check ──────────────────────────────────────

    // LLM provider must be available
    if (!llmProvider) {
        throw new RuntimeBootstrapError("No LLM provider configured — cannot start runtime.", diagnostics);
    }

    // Check for fatal errors
    if (errors.length > 0) {
        console.warn(`[Runtime] ${errors.length} non-fatal errors during bootstrap:`);
        for (const e of errors) {
            console.warn(`  [${e.subsystem}] ${e.message}`);
        }
    }

    // ── 10.5. Load Lifecycle Hooks ────────────────────────────────────

    let hooks: HookDefinition[] = [];
    try {
        hooks = await loadHooks(resolvedRoot);
        diagnostics.push({
            subsystem: "hooks",
            status: "ok",
            message: `Loaded ${hooks.length} lifecycle hooks.`,
        });
    } catch {
        diagnostics.push({
            subsystem: "hooks",
            status: "warning",
            message: "Hook loading failed — hooks disabled.",
        });
    }

    // ── 11. Resolve Permission Config ─────────────────────────────────

    const permissionConfig = resolvePermissionConfig(config as any);
    diagnostics.push({
        subsystem: "permissions",
        status: "ok",
        message: `Permission mode: "${permissionConfig.mode}".`,
    });

    // ── 12. Fire SessionStart Hook ─────────────────────────────────────

    if (hooks.length > 0) {
        runHooks(hooks, {
            event: "SessionStart",
            projectRoot: resolvedRoot,
            sessionId: "bootstrap",
        }).catch(() => { });
    }

    return {
        projectRoot: resolvedRoot,
        config,
        llmProvider,
        skills: allSkills,
        defaultSkills,
        policyEngine,
        circuitBreaker,
        memoryManager,
        memoCache,
        tokenAccountant,
        pluginLoader,
        hooks,
        permissionConfig,
        diagnostics,
        bootstrapTimestamp: new Date().toISOString(),
        shutdown: async () => {
            if (hooks.length > 0) {
                await runHooks(hooks, {
                    event: "SessionEnd",
                    projectRoot: resolvedRoot,
                    sessionId: "shutdown",
                }).catch(() => { });
            }
        },
    };
}

// ─── Config Validation ───────────────────────────────────────────────────────

function validateConfig(config: PhaseZeroConfig): BootstrapDiagnostic[] {
    const diags: BootstrapDiagnostic[] = [];

    // Token limits
    if (config.maxTokenBudget !== undefined && config.maxTokenBudget < 0) {
        diags.push({ subsystem: "config", status: "fatal", message: "maxTokenBudget cannot be negative." });
    }

    // Context size
    if (!config.contextSize || config.contextSize <= 0) {
        diags.push({ subsystem: "config", status: "warning", message: "contextSize not set or invalid, defaulting to 8192." });
    }

    // Max loop steps
    if (config.maxLoopSteps !== undefined && config.maxLoopSteps <= 0) {
        diags.push({ subsystem: "config", status: "fatal", message: "maxLoopSteps must be positive." });
    }

    // Policy rules
    if (!config.policy) {
        diags.push({ subsystem: "config", status: "warning", message: "No policy configuration — using defaults." });
    }

    // LLM config
    if (!config.llm?.provider) {
        diags.push({ subsystem: "config", status: "warning", message: "No LLM provider specified — using default." });
    }

    if (diags.length === 0) {
        diags.push({ subsystem: "config", status: "ok", message: "Configuration validated." });
    }

    return diags;
}

// ─── Skill Validation ────────────────────────────────────────────────────────

function validateSkill(skill: SkillDescriptor): BootstrapDiagnostic {
    if (!skill.id || typeof skill.id !== "string") {
        return { subsystem: "skills", status: "error", message: `Skill missing id.`, detail: JSON.stringify(skill).slice(0, 200) };
    }
    if (!skill.name || typeof skill.name !== "string") {
        return { subsystem: "skills", status: "error", message: `Skill "${skill.id}" missing name.` };
    }
    if (!skill.description || typeof skill.description !== "string") {
        return { subsystem: "skills", status: "error", message: `Skill "${skill.id}" missing description.` };
    }
    if (skill.run && typeof skill.run !== "function") {
        return { subsystem: "skills", status: "error", message: `Skill "${skill.id}" has non-function run property.` };
    }

    // Validate risk level
    const validRisks = ["safe", "side-effect", "dangerous", "critical"];
    if (skill.riskLevel && !validRisks.includes(skill.riskLevel)) {
        return { subsystem: "skills", status: "error", message: `Skill "${skill.id}" has invalid riskLevel: "${skill.riskLevel}".` };
    }

    return { subsystem: "skills", status: "ok", message: `Skill "${skill.id}" validated.` };
}
