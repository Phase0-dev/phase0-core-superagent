/**
 * Circuit Breaker & Resilience — §8.
 *
 * Provides:
 *   - Per-tool circuit breaker (half-open/open/closed states)
 *   - Tool timeout guard with configurable limits
 *   - Tool retry policy with exponential backoff
 *   - Sub-agent circuit breaker
 *   - Global meltdown protection (cascading-failure prevention)
 *   - Recovery summary generation
 */

import fs from "node:fs/promises";
import path from "node:path";

// ─── Types ───────────────────────────────────────────────────────────────────

export type CircuitState = "closed" | "open" | "half-open";

export interface CircuitBreakerConfig {
    /** Number of consecutive failures to open the circuit. Default 3. */
    failureThreshold?: number;
    /** Time in ms to wait before trying half-open. Default 30,000. */
    cooldownMs?: number;
    /** Number of successes needed in half-open to close the circuit. Default 1. */
    halfOpenSuccessThreshold?: number;
}

export interface RetryPolicy {
    /** Max retry attempts. Default 2. */
    maxRetries?: number;
    /** Base delay in ms for exponential backoff. Default 1000. */
    baseDelayMs?: number;
    /** Maximum delay before giving up. Default 10,000. */
    maxDelayMs?: number;
    /** Whether to use jitter for backoff. Default true. */
    jitter?: boolean;
}

export interface MeltdownConfig {
    /** Max total failures across all tools before global shutdown. Default 10. */
    globalFailureThreshold?: number;
    /** Time window in ms for counting failures. Default 60,000. */
    windowMs?: number;
    /** Auto-reset after meltdown cool ms. Default 120,000. */
    autoResetMs?: number;
}

interface ToolCircuitRecord {
    toolId: string;
    state: CircuitState;
    failureCount: number;
    successCount: number;
    lastFailureAt: number;
    lastSuccessAt: number;
    openedAt: number;
    errors: string[];
}

interface RecoverySummaryEntry {
    timestamp: string;
    toolId: string;
    failureCount: number;
    lastError: string;
    state: CircuitState;
    recoveryAction: string;
}

// ─── Circuit Breaker ─────────────────────────────────────────────────────────

export class CircuitBreaker {
    private circuits = new Map<string, ToolCircuitRecord>();
    private config: Required<CircuitBreakerConfig>;

    // Global meltdown state
    private globalFailures: number[] = []; // timestamps
    private meltdownConfig: Required<MeltdownConfig>;
    private meltdownActive = false;
    private meltdownStartedAt = 0;

    // Recovery log
    private recoveryLog: RecoverySummaryEntry[] = [];
    private projectRoot: string;

    constructor(
        projectRoot: string,
        circuitConfig?: CircuitBreakerConfig,
        meltdownConfig?: MeltdownConfig,
    ) {
        this.projectRoot = projectRoot;
        this.config = {
            failureThreshold: circuitConfig?.failureThreshold ?? 3,
            cooldownMs: circuitConfig?.cooldownMs ?? 30_000,
            halfOpenSuccessThreshold: circuitConfig?.halfOpenSuccessThreshold ?? 1,
        };
        this.meltdownConfig = {
            globalFailureThreshold: meltdownConfig?.globalFailureThreshold ?? 10,
            windowMs: meltdownConfig?.windowMs ?? 60_000,
            autoResetMs: meltdownConfig?.autoResetMs ?? 120_000,
        };
    }

    // ── Pre-Execution Check ────────────────────────────────────────────

    /**
     * Check if a tool is allowed to execute.
     * Returns { allowed, reason }.
     */
    canExecute(toolId: string): { allowed: boolean; reason?: string } {
        // Check global meltdown
        if (this.meltdownActive) {
            const elapsed = Date.now() - this.meltdownStartedAt;
            if (elapsed < this.meltdownConfig.autoResetMs) {
                return {
                    allowed: false,
                    reason: `Global meltdown active. All tool execution suspended for ${Math.ceil((this.meltdownConfig.autoResetMs - elapsed) / 1000)}s.`,
                };
            }
            // Auto-reset
            this.meltdownActive = false;
            this.globalFailures = [];
            console.log("[CircuitBreaker] Global meltdown auto-reset.");
        }

        const circuit = this.circuits.get(toolId);
        if (!circuit) return { allowed: true };

        switch (circuit.state) {
            case "closed":
                return { allowed: true };

            case "open": {
                const elapsed = Date.now() - circuit.openedAt;
                if (elapsed >= this.config.cooldownMs) {
                    // Transition to half-open
                    circuit.state = "half-open";
                    circuit.successCount = 0;
                    return { allowed: true, reason: "Circuit is half-open (testing recovery)." };
                }
                return {
                    allowed: false,
                    reason: `Circuit open for "${toolId}". Cooldown: ${Math.ceil((this.config.cooldownMs - elapsed) / 1000)}s remaining. Failures: ${circuit.failureCount}. Last error: ${circuit.errors[circuit.errors.length - 1] || "unknown"}`,
                };
            }

            case "half-open":
                return { allowed: true, reason: "Circuit is half-open (testing recovery)." };

            default:
                return { allowed: true };
        }
    }

    // ── Record Outcome ─────────────────────────────────────────────────

    recordSuccess(toolId: string): void {
        const circuit = this.getOrCreate(toolId);
        circuit.lastSuccessAt = Date.now();

        if (circuit.state === "half-open") {
            circuit.successCount++;
            if (circuit.successCount >= this.config.halfOpenSuccessThreshold) {
                // Recovery: close the circuit
                circuit.state = "closed";
                circuit.failureCount = 0;
                circuit.errors = [];
                this.logRecovery(toolId, circuit, "Circuit closed after successful recovery.");
            }
        } else if (circuit.state === "closed") {
            // Reset failure count on success
            circuit.failureCount = 0;
            circuit.errors = [];
        }
    }

    recordFailure(toolId: string, error: string): void {
        const circuit = this.getOrCreate(toolId);
        circuit.lastFailureAt = Date.now();
        circuit.failureCount++;
        circuit.errors.push(error.slice(0, 200));
        if (circuit.errors.length > 5) circuit.errors.shift();

        // Record for global meltdown tracking
        this.globalFailures.push(Date.now());

        if (circuit.state === "half-open") {
            // Failed during recovery test — re-open
            circuit.state = "open";
            circuit.openedAt = Date.now();
            this.logRecovery(toolId, circuit, "Circuit re-opened after half-open failure.");
        } else if (
            circuit.state === "closed" &&
            circuit.failureCount >= this.config.failureThreshold
        ) {
            // Trip the circuit
            circuit.state = "open";
            circuit.openedAt = Date.now();
            this.logRecovery(toolId, circuit, `Circuit opened after ${circuit.failureCount} failures.`);
        }

        // Check global meltdown
        this.checkGlobalMeltdown();
    }

    // ── Global Meltdown ────────────────────────────────────────────────

    private checkGlobalMeltdown(): void {
        const now = Date.now();
        const cutoff = now - this.meltdownConfig.windowMs;

        // Remove old failures outside window
        this.globalFailures = this.globalFailures.filter((t) => t > cutoff);

        if (this.globalFailures.length >= this.meltdownConfig.globalFailureThreshold) {
            this.meltdownActive = true;
            this.meltdownStartedAt = now;
            console.error(
                `[CircuitBreaker] GLOBAL MELTDOWN: ${this.globalFailures.length} failures in ${this.meltdownConfig.windowMs}ms window. All tool execution suspended.`,
            );
        }
    }

    isMeltdownActive(): boolean {
        if (!this.meltdownActive) return false;

        // Check auto-reset
        if (Date.now() - this.meltdownStartedAt >= this.meltdownConfig.autoResetMs) {
            this.meltdownActive = false;
            this.globalFailures = [];
            return false;
        }
        return true;
    }

    // ── Sub-Agent Circuit Breaker ──────────────────────────────────────

    /**
     * Check if sub-agents are allowed to spawn.
     * Uses the same circuit breaker pattern with toolId "sub_agent_spawn".
     */
    canSpawnSubAgent(): { allowed: boolean; reason?: string } {
        return this.canExecute("__sub_agent_spawn__");
    }

    recordSubAgentSuccess(): void {
        this.recordSuccess("__sub_agent_spawn__");
    }

    recordSubAgentFailure(error: string): void {
        this.recordFailure("__sub_agent_spawn__", error);
    }

    // ── Recovery Summary ───────────────────────────────────────────────

    private logRecovery(
        toolId: string,
        circuit: ToolCircuitRecord,
        action: string,
    ): void {
        this.recoveryLog.push({
            timestamp: new Date().toISOString(),
            toolId,
            failureCount: circuit.failureCount,
            lastError: circuit.errors[circuit.errors.length - 1] || "unknown",
            state: circuit.state,
            recoveryAction: action,
        });
        // Keep log bounded
        if (this.recoveryLog.length > 50) {
            this.recoveryLog = this.recoveryLog.slice(-30);
        }
    }

    async generateRecoverySummary(): Promise<string> {
        if (this.recoveryLog.length === 0) {
            return "No circuit breaker events recorded.";
        }

        const lines: string[] = ["## Circuit Breaker Recovery Summary", ""];

        // Active circuits
        const activeCircuits = Array.from(this.circuits.values()).filter(
            (c) => c.state !== "closed",
        );
        if (activeCircuits.length > 0) {
            lines.push("### Active Circuits (Non-Closed)");
            for (const c of activeCircuits) {
                lines.push(
                    `- **${c.toolId}**: ${c.state} (failures: ${c.failureCount}, last error: ${c.errors[c.errors.length - 1] || "unknown"})`,
                );
            }
            lines.push("");
        }

        // Recent events
        lines.push("### Recent Events");
        for (const entry of this.recoveryLog.slice(-10)) {
            lines.push(
                `- [${entry.timestamp}] **${entry.toolId}**: ${entry.recoveryAction} (errors: ${entry.failureCount})`,
            );
        }

        // Global meltdown status
        if (this.meltdownActive) {
            lines.push("");
            lines.push(
                `### ⚠️ GLOBAL MELTDOWN ACTIVE (since ${new Date(this.meltdownStartedAt).toISOString()})`,
            );
        }

        return lines.join("\n");
    }

    async persistRecoverySummary(): Promise<void> {
        try {
            const dir = path.join(this.projectRoot, ".phasezero", "logs");
            await fs.mkdir(dir, { recursive: true });
            const summary = await this.generateRecoverySummary();
            await fs.writeFile(
                path.join(dir, "circuit-breaker-summary.md"),
                summary,
                "utf-8",
            );
        } catch {
            // Non-fatal
        }
    }

    // ── Helpers ────────────────────────────────────────────────────────

    private getOrCreate(toolId: string): ToolCircuitRecord {
        let circuit = this.circuits.get(toolId);
        if (!circuit) {
            circuit = {
                toolId,
                state: "closed",
                failureCount: 0,
                successCount: 0,
                lastFailureAt: 0,
                lastSuccessAt: 0,
                openedAt: 0,
                errors: [],
            };
            this.circuits.set(toolId, circuit);
        }
        return circuit;
    }

    /** Reset a specific tool's circuit breaker. */
    reset(toolId: string): void {
        this.circuits.delete(toolId);
    }

    /** Reset all circuit breakers. */
    resetAll(): void {
        this.circuits.clear();
        this.globalFailures = [];
        this.meltdownActive = false;
    }

    getCircuitState(toolId: string): CircuitState {
        return this.circuits.get(toolId)?.state || "closed";
    }

    getAllOpenCircuits(): string[] {
        return Array.from(this.circuits.entries())
            .filter(([_, c]) => c.state !== "closed")
            .map(([id]) => id);
    }
}

// ─── Retry Utility ───────────────────────────────────────────────────────────

/**
 * Execute a function with retry and exponential backoff.
 */
export async function withRetry<T>(
    fn: () => Promise<T>,
    policy: RetryPolicy = {},
    circuitBreaker?: CircuitBreaker,
    toolId?: string,
): Promise<T> {
    const maxRetries = policy.maxRetries ?? 2;
    const baseDelay = policy.baseDelayMs ?? 1000;
    const maxDelay = policy.maxDelayMs ?? 10_000;
    const jitter = policy.jitter ?? true;

    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        // Check circuit breaker
        if (circuitBreaker && toolId) {
            const check = circuitBreaker.canExecute(toolId);
            if (!check.allowed) {
                throw new Error(`Circuit breaker: ${check.reason}`);
            }
        }

        try {
            const result = await fn();
            if (circuitBreaker && toolId) {
                circuitBreaker.recordSuccess(toolId);
            }
            return result;
        } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));

            if (circuitBreaker && toolId) {
                circuitBreaker.recordFailure(toolId, lastError.message);
            }

            if (attempt < maxRetries) {
                let delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
                if (jitter) {
                    delay += Math.random() * delay * 0.3;
                }
                await new Promise((resolve) => setTimeout(resolve, delay));
            }
        }
    }

    throw lastError || new Error("Retry exhausted with no error captured.");
}

// ─── Timeout Guard ───────────────────────────────────────────────────────────

/**
 * Execute a function with a timeout guard.
 * If the function doesn't complete within the timeout, it throws.
 */
export async function withTimeoutGuard<T>(
    fn: () => Promise<T>,
    timeoutMs: number,
    label = "operation",
): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`Timeout: ${label} did not complete within ${timeoutMs}ms.`));
        }, timeoutMs);

        fn()
            .then((result) => {
                clearTimeout(timer);
                resolve(result);
            })
            .catch((err) => {
                clearTimeout(timer);
                reject(err);
            });
    });
}
