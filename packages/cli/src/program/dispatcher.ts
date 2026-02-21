/**
 * CLI Command Dispatcher.
 * Maps high-level intent commands to the Agent Runtime.
 */
import { Command } from "commander";
import { executeUserRequest } from "@phasezero/core";
// Use relative imports or re-export from core to avoid issues. 
// Assuming core exports these.
import {
    loadConfig,
    resolveConfigPath,
    createProviderFromPreset,
    ensureAgentWorkspace,
    type ExecutionTier,
    type PhaseZeroConfig,
    type ExecutionResponse
} from "@phasezero/core";
import { PhaseZeroDisplay } from "../ui/display.js";
import path from "node:path";
// @ts-ignore
import ora from "ora";

export type SemanticCategory =
    | "BUILD"
    | "ANALYSIS"
    | "STRATEGY"
    | "AUTONOMOUS"
    | "MEMORY"
    | "DASHBOARD"
    | "ADVANCED"
    | "SYSTEM";

export interface SemanticCommandDef {
    name: string;
    description: string;
    category: SemanticCategory;
    tier: ExecutionTier;
    /** Optional prompt template. If provided, input is appended. */
    template?: string;
    /** If true, requires confirmation before running (not implemented yet). */
    confirm?: boolean;
}

/**
 * Register a list of semantic commands to the CLI program.
 */
// @ts-ignore
export function registerSemanticCommands(program: Command, commands: SemanticCommandDef[]) {
    for (const cmd of commands) {
        program
            .command(cmd.name)
            .description(cmd.description)
            .argument("[input]", "Input prompt, file, or arguments")
            .action(async (input: string) => {
                await runSemanticCommand(cmd, input || "");
            });
    }
}

/**
 * Execute a semantic command via the Agent Runtime.
 */
async function runSemanticCommand(def: SemanticCommandDef, input: string) {
    // 1. Boot Sequence (if not already simulated, but for singular commands we just show header)
    console.log("");
    PhaseZeroDisplay.printSection(def.category as string, `${def.name.toUpperCase()} initiated...`);

    const spinner = ora("Initializing runtime...").start();

    try {
        const projectRoot = path.resolve(process.cwd());

        // Ensure workspace exists
        await ensureAgentWorkspace({ dir: projectRoot, ensureBootstrapFiles: true });

        // Load config
        const configPath = resolveConfigPath({ projectRoot });
        const config = await loadConfig(configPath);

        if (!config || !config.llm) {
            spinner.fail("Config Error");
            PhaseZeroDisplay.printError("No LLM provider configured.", "Run 'phasezero setup' first.");
            return;
        }

        // Initialize LLM
        const llmProvider = createProviderFromPreset(config.llm.provider, {
            apiKey: config.llm.apiKey,
            baseUrl: config.llm.baseUrl,
            model: config.llm.model,
            timeoutMs: config.llm.timeoutMs
        });

        spinner.text = "analyzing request...";

        // Construct Prompt
        let fullPrompt = "";
        if (def.template) {
            fullPrompt = def.template.replace("{{input}}", input);
        } else {
            // Default behavior if no template: prefix with command name
            fullPrompt = `${def.name}: ${input}`;
        }

        // Display Analysis (Simulated or Real)
        spinner.stop();
        console.log("");
        PhaseZeroDisplay.printAnalysis(`Intent: ${def.name.toUpperCase()}\nInput: ${input || "(no input)"}\nTier: ${def.tier}`);

        // Execute
        const execSpinner = ora("Executing...").start();

        // @ts-ignore
        const result: ExecutionResponse = await executeUserRequest({
            userInput: fullPrompt,
            tier: def.tier as any, // Cast because CLI might pass string "2" but type expects number/string union
            sessionId: `cli-${def.name}-${Date.now()}`
        }, config, llmProvider);

        execSpinner.stop();

        // Output formatting
        if (result.ok) {
            if ((result as any).steps && (result as any).steps.length > 0) {
                // Show plan if available
                const plan = ((result as any).steps as any[]).flatMap((s: any) =>
                    s.toolCalls ? s.toolCalls.map((tc: any) => `${tc.toolId}: ${tc.justification || "Executed"}`) : []
                );
                if (plan.length) PhaseZeroDisplay.printPlan(plan);
            }

            if (result.output) {
                PhaseZeroDisplay.printOutput(result.output);
            } else {
                PhaseZeroDisplay.printOutput("(Command completed with no direct text output)");
            }
        } else {
            PhaseZeroDisplay.printError("Execution Failed", result.error);
        }

    } catch (err) {
        spinner.stop();
        PhaseZeroDisplay.printFailsafe(err instanceof Error ? err.message : String(err));
        process.exit(1);
    }
}
