/**
 * Interactive Console Command (REPL).
 * Implements the "PhaseZero Identity" boot sequence and interactive loop.
 */

import { Command } from "commander";
// @ts-ignore
import inquirer from "inquirer";
import { PhaseZeroDisplay } from "../../ui/display.js";
import {
    loadConfig,
    resolveConfigPath,
    executeUserRequest,
    bootstrapRuntime,
    createProviderFromPreset,
    type PhaseZeroConfig,
    type LLMProvider,
    type ExecutionResponse
} from "@phasezero/core";
import path from "node:path";
import fs from "node:fs/promises";

export function registerInteractiveCommand(program: Command) {
    program
        .command("open-console")
        .alias("console")
        .alias("c")
        .description("Launch interactive CLI console with full PhaseZero identity")
        .action(async () => {
            await runInteractiveConsole();
        });
}

export async function runInteractiveConsole() {
    // 1. Boot Sequence
    await PhaseZeroDisplay.renderBootSequence();

    // 2. Initialize Core
    const projectRoot = path.resolve(process.cwd());
    let config: PhaseZeroConfig;
    let llmProvider: LLMProvider | undefined;

    try {
        const configPath = resolveConfigPath({ projectRoot });
        config = await loadConfig(configPath);

        if (config.llm) {
            llmProvider = createProviderFromPreset(config.llm.provider, {
                apiKey: config.llm.apiKey,
                baseUrl: config.llm.baseUrl,
                model: config.llm.model,
                timeoutMs: config.llm.timeoutMs
            });
        }
    } catch (err) {
        PhaseZeroDisplay.printError("Configuration Load Failed", err instanceof Error ? err.message : String(err));
        return;
    }

    // Bootstrap Runtime (eager load for status/diagnostics)
    let runtimeContext;
    if (llmProvider) {
        try {
            runtimeContext = await bootstrapRuntime(projectRoot, config, llmProvider);
        } catch (err) {
            PhaseZeroDisplay.printError("Runtime Bootstrap Failed", err instanceof Error ? err.message : String(err));
            // Continue in degraded mode? No, critical failure.
            return;
        }
    } else {
        PhaseZeroDisplay.printOutput("[WARNING] No LLM Provider configured. System is in read-only/offline mode.");
    }

    // 3. Command Loop
    let sessionId = `session-${Date.now()}`;

    while (true) {
        const { command } = await inquirer.prompt([
            {
                type: "input",
                name: "command",
                message: ">",
                prefix: "",
                suffix: "",
            },
        ]);

        const input = command.trim();
        if (!input) continue;

        if (input === "exit" || input === "quit") {
            console.log("Shutting down core...");
            process.exit(0);
        }

        if (input === "clear") {
            console.clear();
            continue;
        }

        // Status intercept
        if (input === "status") {
            if (runtimeContext) {
                const tokenStatus = runtimeContext.tokenAccountant.getStatus();
                PhaseZeroDisplay.printSection("RUNTIME STATUS", `
tokens: ${tokenStatus.totalUsed} / ${tokenStatus.totalBudget}
Status: ${tokenStatus.warningLevel}
           `.trim());
            } else {
                PhaseZeroDisplay.printOutput("Runtime not initialized (No LLM).");
            }
            continue;
        }

        if (!llmProvider) {
            PhaseZeroDisplay.printError("LLM Provider Required", "Please configure an LLM provider to execute commands.");
            continue;
        }

        await handleCommand(input, projectRoot, config, llmProvider, sessionId);
    }
}

async function handleCommand(
    input: string,
    projectRoot: string,
    config: PhaseZeroConfig,
    llmProvider: LLMProvider,
    sessionId: string
) {
    console.log(""); // Spacing

    try {
        const request = {
            userInput: input,
            sessionId,
            tier: "auto" as const
        };

        const result = await executeUserRequest(request, config, llmProvider);

        if (result.steps && result.steps.length > 0) {
            // Analysis = Reasoning from first step
            const firstStep = result.steps[0] as any;
            if (firstStep.reasoning) {
                PhaseZeroDisplay.printSection("ANALYSIS", firstStep.reasoning.split('\n').slice(0, 5).join('\n') + "...");
            }

            // Plan = Tool calls sequence
            const plan = result.steps.flatMap((s: any) =>
                s.toolCalls ? s.toolCalls.map((tc: any) => `${tc.toolId}: ${tc.justification || "Execute tool"}`) : []
            );
            if (plan.length > 0) {
                PhaseZeroDisplay.printPlan(plan);
            } else {
                PhaseZeroDisplay.printPlan(["Direct Response Generation"]);
            }
        } else {
            PhaseZeroDisplay.printSection("ANALYSIS", "Direct execution.");
        }

        if (result.error) {
            PhaseZeroDisplay.printError(result.errorCode || "EXECUTION_FAILED", result.error);
        } else {
            PhaseZeroDisplay.printOutput(result.output || "(No output)");
        }

    } catch (error) {
        PhaseZeroDisplay.printFailsafe(error instanceof Error ? error.message : String(error));
    }
}
