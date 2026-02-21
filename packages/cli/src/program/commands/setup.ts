/**
 * Command: setup — Full interactive project initialization wizard.
 *
 * Inspired by OpenClaw's onboarding flow:
 * - Interactive, step-by-step project + LLM provider configuration
 * - Ollama auto-discovery & model listing
 * - Non-interactive mode for CI/scripting
 * - Validation, defaults, and clear error handling
 */
import { Command } from "commander";
// @ts-ignore
import inquirer from "inquirer";
// @ts-ignore
import chalk from "chalk";
// @ts-ignore
import ora from "ora";
import path from "node:path";
import fs from "node:fs/promises";
import { PhaseZeroDisplay } from "../../ui/display.js";
import {
    runBootstrapCycle,
    ensureAgentWorkspace,
    ensureGlobalPhaseZero,
    loadConfig,
    writeConfig,
    resolveConfigPath,
    listProviderPresets,
    getProviderPreset,
    discoverOllamaModels,
    discoverVllmModels,
    PROVIDER_PRESETS,
} from "@phasezero/core";
import type { PhaseZeroConfig } from "@phasezero/core";

// ──────── Banner & Branding ────────

// No-op banner (handled by PhaseZeroDisplay.renderBootSequence)
function printBanner() {
    // PhaseZeroDisplay.renderBootSequence() is async and usually called at command start. 
    // We'll rely on calling it explicitly in the action handler.
}

function printSection(_emoji: string, title: string) {
    // Ignore emoji, use strict section header
    PhaseZeroDisplay.printSection("SETUP", title);
}

function printSuccess(msg: string) {
    console.log(chalk.gray(`[OK] ${msg}`));
}

function printInfo(msg: string) {
    console.log(chalk.gray(`[INFO] ${msg}`));
}

function printWarning(msg: string) {
    console.log(chalk.yellow(`[WARN] ${msg}`));
}

// ──────── Provider Choices ────────

function buildProviderChoices() {
    const presets = listProviderPresets();
    return [
        ...presets.map((p) => ({
            name: `${p.name.padEnd(20)} ${chalk.gray(p.description)}`,
            value: p.id,
        })),
        new inquirer.Separator() as any,
        {
            name: `${"Custom endpoint".padEnd(20)} ${chalk.gray("Any OpenAI-compatible API")}`,
            value: "__custom__",
        },
    ];
}

function buildModelChoices(preset: ReturnType<typeof getProviderPreset>, discovered?: Array<{ id: string; name: string }>) {
    const choices: Array<{ name: string; value: string }> = [];

    // Show discovered (live) models first
    if (discovered && discovered.length > 0) {
        discovered.forEach((m) => {
            choices.push({
                name: `${m.name || m.id} ${chalk.green("(live)")}`,
                value: m.id,
            });
        });
    }

    // Then built-in preset models
    if (preset?.models && preset.models.length > 0) {
        // Add separator if we have discovered models
        if (discovered && discovered.length > 0) {
            choices.push(new inquirer.Separator() as any);
        }
        for (const m of preset.models) {
            // Don't duplicate if already found in discovery
            if (!choices.some((c) => c.value === m.id)) {
                choices.push({
                    name: `${m.name} ${chalk.gray(`[${m.id}]`)}`,
                    value: m.id,
                });
            }
        }
    }

    // Always show manual entry option
    if (choices.length > 0) {
        choices.push(new inquirer.Separator() as any);
    }
    choices.push({
        name: chalk.gray("[MANUAL] Enter model ID manually (any model)"),
        value: "__manual__",
    });

    return choices;
}

// ──────── Wizard Steps ────────

async function stepProjectInfo(absDir: string) {
    printSection("📁", "Project Setup");

    const answers = await inquirer.prompt([
        {
            type: "input",
            name: "projectName",
            message: chalk.white("Project name:"),
            default: path.basename(absDir),
            validate: (v: string) => (v.trim() ? true : "Project name is required"),
        },
        {
            type: "input",
            name: "githubRepo",
            message: chalk.white("GitHub repo (optional):"),
            default: "",
        },
        {
            type: "list",
            name: "powerLevel",
            message: chalk.white("Agent power level:"),
            choices: [
                { name: `${"Low".padEnd(10)} ${chalk.gray("Conservative — fewer tool calls, shallow reasoning")}`, value: "low" },
                { name: `${"Medium".padEnd(10)} ${chalk.gray("Balanced — reasonable depth, most use cases")}`, value: "medium" },
                { name: `${"High".padEnd(10)} ${chalk.gray("Aggressive — deep reasoning, sub-agents, full tool use")}`, value: "high" },
            ],
            default: "medium",
        },
    ]);

    return answers;
}

async function stepProviderConfig() {
    printSection("🤖", "AI Model Provider");
    console.log(chalk.gray("  Choose how PhaseZero connects to an AI model.\n"));

    const { provider } = await inquirer.prompt([
        {
            type: "list",
            name: "provider",
            message: chalk.white("Select a provider:"),
            choices: buildProviderChoices(),
            pageSize: 12,
        },
    ]);

    if (provider === "__custom__") {
        return await stepCustomProvider();
    }

    const preset = getProviderPreset(provider);
    if (!preset) throw new Error(`Unknown provider: ${provider}`);

    // ── API Key ──
    let apiKey = "";
    if (preset.requiresApiKey) {
        const envVar = preset.envApiKeyVar;
        const fromEnv = envVar ? process.env[envVar] : undefined;

        if (fromEnv) {
            printSuccess(`API key found in environment: ${chalk.cyan("$" + envVar)}`);
            apiKey = fromEnv;
        } else {
            // Ask user if they want to use password input or regular input
            const { inputMethod } = await inquirer.prompt([
                {
                    type: "list",
                    name: "inputMethod",
                    message: chalk.white("How would you like to enter your API key?"),
                    choices: [
                        { name: "Password input (hidden)", value: "password" },
                        { name: "Regular input (visible)", value: "input" },
                    ],
                    default: "password",
                },
            ]);

            if (inputMethod === "password") {
                const { key } = await inquirer.prompt([
                    {
                        type: "password",
                        name: "key",
                        message: chalk.white(
                            `Enter your ${preset.name} API key${envVar ? chalk.gray(` (or set ${envVar})`) : ""}:`,
                        ),
                        validate: (v: string) => {
                            const trimmed = v?.trim() || "";
                            return trimmed.length > 0 ? true : "API key is required for this provider";
                        },
                    },
                ]);
                apiKey = key?.trim() || "";
            } else {
                const { key } = await inquirer.prompt([
                    {
                        type: "input",
                        name: "key",
                        message: chalk.white(
                            `Enter your ${preset.name} API key${envVar ? chalk.gray(` (or set ${envVar})`) : ""}:`,
                        ),
                        validate: (v: string) => {
                            const trimmed = v?.trim() || "";
                            return trimmed.length > 0 ? true : "API key is required for this provider";
                        },
                    },
                ]);
                apiKey = key?.trim() || "";
            }

            if (!apiKey) {
                throw new Error("API key is required but was not provided");
            }
        }
    }

    // ── Base URL ──
    let baseUrl = preset.defaultBaseUrl;
    const { customUrl } = await inquirer.prompt([
        {
            type: "confirm",
            name: "customUrl",
            message: chalk.white(`Use default endpoint? ${chalk.gray(preset.defaultBaseUrl)}`),
            default: true,
        },
    ]);
    if (!customUrl) {
        const { url } = await inquirer.prompt([
            {
                type: "input",
                name: "url",
                message: chalk.white("Custom base URL:"),
                default: preset.defaultBaseUrl,
                validate: (v: string) => {
                    try {
                        new URL(v);
                        return true;
                    } catch {
                        return "Please enter a valid URL";
                    }
                },
            },
        ]);
        baseUrl = url.trim();
    }

    // ── Model Discovery (Ollama / vLLM / Google) ──
    let discoveredModels: Array<{ id: string; name: string }> = [];
    if (preset.supportsDiscovery) {
        const spinner = ora(chalk.cyan(`Discovering models on ${preset.name}...`)).start();
        try {
            if (preset.id === "ollama") {
                discoveredModels = await discoverOllamaModels(baseUrl);
            } else if (preset.id === "vllm") {
                discoveredModels = await discoverVllmModels(baseUrl, apiKey);
            } else if (preset.id === "google" && apiKey) {
                const { discoverGoogleModels } = await import("@phasezero/core");
                await discoverGoogleModels(baseUrl, apiKey);
                // Google doesn't expose models list, so we'll rely on preset models + manual entry
                spinner.info(chalk.blue(`Google models available via manual entry (e.g., gemini-2.5-pro, gemini-1.5-pro)`));
            }
            if (discoveredModels.length > 0) {
                spinner.succeed(chalk.green(`Found ${discoveredModels.length} model(s) on ${preset.name}`));
            } else if (preset.id !== "google") {
                spinner.warn(chalk.yellow(`No models found — is ${preset.name} running?`));
            }
        } catch {
            if (preset.id !== "google") {
                spinner.warn(chalk.yellow(`Could not reach ${preset.name} at ${baseUrl}`));
            } else {
                spinner.info(chalk.blue(`You can enter any Google model ID manually`));
            }
        }
    }

    // ── Model Selection ──
    let model = preset.defaultModel || "";
    const modelChoices = buildModelChoices(preset, discoveredModels);

    // Always show model selection (even if only manual option)
    const { selectedModel } = await inquirer.prompt([
        {
            type: "list",
            name: "selectedModel",
            message: chalk.white("Select a model:"),
            choices: modelChoices.length > 0 ? modelChoices : [
                {
                    name: chalk.gray("⌨  Enter model ID manually"),
                    value: "__manual__",
                },
            ],
            pageSize: 15,
        },
    ]);

    if (selectedModel === "__manual__") {
        const { manualModel } = await inquirer.prompt([
            {
                type: "input",
                name: "manualModel",
                message: chalk.white("Enter model ID (e.g., gemini-2.5-pro, gemini-1.5-pro, etc.):"),
                default: preset.defaultModel || "",
                validate: (v: string) => {
                    const trimmed = v?.trim() || "";
                    return trimmed.length > 0 ? true : "Model ID is required";
                },
            },
        ]);
        model = manualModel.trim();
    } else {
        model = selectedModel;
    }

    // ── Timeout ──
    const defaultTimeout =
        preset.id === "ollama" ? 120_000 :
            preset.id === "huggingface" ? 90_000 :
                60_000;
    const { timeoutMs } = await inquirer.prompt([
        {
            type: "number",
            name: "timeoutMs",
            message: chalk.white("Request timeout (ms):"),
            default: defaultTimeout,
            validate: (v: number) => (v > 0 ? true : "Must be > 0"),
        },
    ]);

    return {
        provider: preset.id,
        baseUrl,
        apiKey,
        model,
        timeoutMs,
    };
}

async function stepCustomProvider() {
    printSection("🔧", "Custom Provider");
    console.log(chalk.gray("  Configure any OpenAI-compatible API endpoint.\n"));

    const answers = await inquirer.prompt([
        {
            type: "input",
            name: "baseUrl",
            message: chalk.white("Base URL:"),
            validate: (v: string) => {
                try {
                    new URL(v);
                    return true;
                } catch {
                    return "Please enter a valid URL";
                }
            },
        },
        {
            type: "input",
            name: "model",
            message: chalk.white("Model ID:"),
            validate: (v: string) => (v.trim() ? true : "Model ID is required"),
        },
        {
            type: "password",
            name: "apiKey",
            message: chalk.white("API key (leave blank if none):"),
        },
        {
            type: "number",
            name: "timeoutMs",
            message: chalk.white("Request timeout (ms):"),
            default: 60000,
        },
    ]);

    return {
        provider: "custom" as string,
        baseUrl: answers.baseUrl.trim(),
        model: answers.model.trim(),
        apiKey: answers.apiKey?.trim() || "",
        timeoutMs: answers.timeoutMs,
    };
}

async function stepAdvancedOptions(config: PhaseZeroConfig) {
    printSection("⚙️", "Advanced Options");

    const { configure } = await inquirer.prompt([
        {
            type: "confirm",
            name: "configure",
            message: chalk.white("Configure advanced agent settings?"),
            default: false,
        },
    ]);

    if (!configure) return {};

    const answers = await inquirer.prompt([
        {
            type: "number",
            name: "maxLoopSteps",
            message: chalk.white("Max reasoning loop steps:"),
            default: config.maxLoopSteps ?? 10,
            validate: (v: number) => (v > 0 && v <= 100 ? true : "Must be 1–100"),
        },
        {
            type: "number",
            name: "contextSize",
            message: chalk.white("Context window size (tokens):"),
            default: config.contextSize ?? 8192,
            validate: (v: number) => (v >= 1024 ? true : "Must be >= 1024"),
        },
        {
            type: "number",
            name: "sessionHistoryTurns",
            message: chalk.white("Session history turns to retain:"),
            default: config.sessionHistoryTurns ?? 20,
            validate: (v: number) => (v >= 0 ? true : "Must be >= 0"),
        },
        {
            type: "number",
            name: "compressMemoryEveryRuns",
            message: chalk.white("Compress memory every N runs (0 = never):"),
            default: config.compressMemoryEveryRuns ?? 5,
            validate: (v: number) => (v >= 0 ? true : "Must be >= 0"),
        },
        {
            type: "number",
            name: "maxTokenBudget",
            message: chalk.white("Max token budget per run (0 = unlimited):"),
            default: config.maxTokenBudget ?? 0,
            validate: (v: number) => (v >= 0 ? true : "Must be >= 0"),
        },
        {
            type: "number",
            name: "serverPort",
            message: chalk.white("Dashboard server port:"),
            default: config.server?.port ?? 38789,
            validate: (v: number) => (v >= 1 && v <= 65535 ? true : "Must be 1–65535"),
        },
    ]);

    return answers;
}

// ──────── Finalize ────────


function printSummary(absDir: string, llmConfig: any, projectInfo: any) {
    printSection("📋", "Setup Summary");

    const preset = getProviderPreset(llmConfig.provider);

    const rows = [
        ["Project", projectInfo.projectName],
        ["Directory", absDir],
        ["Power Level", projectInfo.powerLevel],
        ["Provider", preset?.name || llmConfig.provider],
        ["Model", llmConfig.model],
        ["Base URL", llmConfig.baseUrl],
        ["API Key", llmConfig.apiKey ? chalk.green("configured") : chalk.yellow("not set")],
    ];

    for (const [label, value] of rows) {
        console.log(`  ${chalk.gray(label.padEnd(14))} ${value}`);
    }
}

// ──────── Non-Interactive ────────

async function runNonInteractive(opts: any) {
    printInfo("Running in non-interactive mode...");

    const baseDir = process.env.INIT_CWD || process.cwd();
    const absDir = opts.dir ? path.resolve(baseDir, opts.dir) : path.resolve(baseDir);
    const configPath = resolveConfigPath({ projectRoot: absDir });
    const config = await loadConfig(configPath);

    const llmProvider = opts.provider || config.llm?.provider || "openai";
    const preset = getProviderPreset(llmProvider);

    const updated: PhaseZeroConfig = {
        ...config,
        projectRoot: absDir,
        projectName: opts.name || config.projectName || path.basename(absDir),
        agentPowerLevel: opts.power || config.agentPowerLevel || "medium",
        llm: {
            provider: llmProvider,
            baseUrl: opts.baseUrl || config.llm?.baseUrl || preset?.defaultBaseUrl || "",
            apiKey: opts.apiKey || config.llm?.apiKey,
            model: opts.model || config.llm?.model || preset?.defaultModel || "",
            timeoutMs: opts.timeout ? parseInt(opts.timeout, 10) : config.llm?.timeoutMs,
        },
    };

    await writeConfig(configPath, updated);
    printSuccess(`Config written: ${configPath}`);

    await ensureGlobalPhaseZero();
    printSuccess("Global ~/.phasezero/ initialized");

    await ensureAgentWorkspace({ dir: absDir, ensureBootstrapFiles: true });
    printSuccess("Project .phasezero/ initialized (including memory, sessions, logs, skills, and agents)");

    try {
        await runBootstrapCycle(absDir);
        printSuccess("Bootstrap cycle complete");
    } catch (e: any) {
        printWarning(`Bootstrap cycle completed with warning: ${e.message || e}`);
        printInfo("The workspace is ready — the agent will work once the provider is available.");
    }
}

// ──────── Main Export ────────

export function registerSetupCommand(program: Command) {
    program
        .command("setup")
        .description("Interactive project initialization & AI model configuration")
        .addHelpText(
            "after",
            () =>
                `\n${chalk.bold("Examples:")}\n` +
                `  ${chalk.gray("$ phasezero setup")}\n` +
                `  ${chalk.gray("$ phasezero setup --dir ./my-project")}\n` +
                `  ${chalk.gray("$ phasezero setup --wizard")}\n` +
                `  ${chalk.gray("$ phasezero setup --non-interactive --provider ollama --model qwen2.5-coder:7b")}\n` +
                `\n${chalk.bold("Supported Providers:")}\n` +
                listProviderPresets()
                    .map((p) => `  ${chalk.cyan(p.id.padEnd(12))} ${p.description}`)
                    .join("\n") +
                "\n",
        )
        .option("-d, --dir <path>", "Project directory (default: cwd)")
        .option("--wizard", "Run full interactive wizard (default behavior)", true)
        .option("--non-interactive", "Run setup without prompts")
        .option("--provider <id>", "LLM provider preset (openai|anthropic|ollama|vllm|qwen|huggingface|google|custom)")
        .option("--model <model>", "Model ID to use")
        .option("--api-key <key>", "Provider API key")
        .option("--base-url <url>", "Custom API base URL")
        .option("--name <name>", "Project name")
        .option("--power <level>", "Agent power level (low|medium|high)")
        .option("--timeout <ms>", "Request timeout in ms")
        .action(async (opts: any) => {
            try {
                // ── Non-Interactive Path ──
                if (opts.nonInteractive) {
                    printBanner();
                    await runNonInteractive(opts);
                    printSuccess("Setup complete (non-interactive)!");
                    return;
                }

                // ── Interactive Wizard ──
                await PhaseZeroDisplay.renderBootSequence();

                // Use the directory where setup is run: --dir overrides; else INIT_CWD (npm); else cwd
                const baseDir = process.env.INIT_CWD || process.cwd();
                const absDir = opts.dir ? path.resolve(baseDir, opts.dir) : path.resolve(baseDir);
                printInfo(`Project directory: ${chalk.white(absDir)}`);

                // Step 1: Project info
                const projectInfo = await stepProjectInfo(absDir);

                // Step 2: LLM Provider
                const llmConfig = await stepProviderConfig();

                // Step 3: Load existing config if any
                const configPath = resolveConfigPath({ projectRoot: absDir });
                let config: PhaseZeroConfig;
                try {
                    config = await loadConfig(configPath);
                } catch {
                    config = {
                        projectName: "",
                        githubRepo: "",
                        agentPowerLevel: "medium",
                        skillsEnabled: {},
                        contextSize: 8192,
                        server: { port: 38789 },
                    };
                }

                // Step 4: Advanced options
                const advanced = await stepAdvancedOptions(config);

                // ── Build final config ──
                const finalConfig: PhaseZeroConfig = {
                    ...config,
                    projectRoot: absDir,
                    projectName: projectInfo.projectName,
                    githubRepo: projectInfo.githubRepo || config.githubRepo || "",
                    agentPowerLevel: projectInfo.powerLevel,
                    llm: {
                        provider: llmConfig.provider,
                        baseUrl: llmConfig.baseUrl,
                        apiKey: llmConfig.apiKey || undefined,
                        model: llmConfig.model,
                        timeoutMs: llmConfig.timeoutMs,
                    },
                    maxLoopSteps: advanced.maxLoopSteps ?? config.maxLoopSteps,
                    contextSize: advanced.contextSize ?? config.contextSize,
                    sessionHistoryTurns: advanced.sessionHistoryTurns ?? config.sessionHistoryTurns,
                    compressMemoryEveryRuns: advanced.compressMemoryEveryRuns ?? config.compressMemoryEveryRuns,
                    maxTokenBudget: advanced.maxTokenBudget ?? config.maxTokenBudget,
                    server: {
                        port: advanced.serverPort ?? config.server?.port ?? 38789,
                    },
                };

                // ── Summary ──
                printSummary(absDir, llmConfig, projectInfo);

                const { confirm } = await inquirer.prompt([
                    {
                        type: "confirm",
                        name: "confirm",
                        message: chalk.white("Proceed with this configuration?"),
                        default: true,
                    },
                ]);

                if (!confirm) {
                    console.log(chalk.yellow("\nSetup cancelled."));
                    return;
                }

                // ── Write config ──
                printSection("💾", "Writing Configuration");
                const spinner = ora(chalk.cyan("Writing config...")).start();

                await writeConfig(configPath, finalConfig);
                spinner.succeed(chalk.green(`Config saved: ${chalk.gray(configPath)}`));

                // ── Workspace setup ──
                const globalSpinner = ora(chalk.cyan("Initializing global ~/.phasezero/...")).start();
                await ensureGlobalPhaseZero();
                globalSpinner.succeed(chalk.green("Global ~/.phasezero/ initialized"));

                const wsSpinner = ora(chalk.cyan("Initializing project .phasezero/...")).start();
                await ensureAgentWorkspace({ dir: absDir, ensureBootstrapFiles: true });
                wsSpinner.succeed(chalk.green("Project .phasezero/ initialized"));


                // ── Bootstrap cycle ──
                const bootSpinner = ora(chalk.cyan("Running initial bootstrap cycle...")).start();
                try {
                    await runBootstrapCycle(absDir);
                    bootSpinner.succeed(chalk.green("Bootstrap cycle complete"));
                } catch (e) {
                    bootSpinner.warn(chalk.yellow(`Bootstrap cycle skipped: ${e}`));
                }

                // ── Connection test ──
                if (llmConfig.provider !== "__custom__" && llmConfig.provider !== "custom") {
                    const testSpinner = ora(chalk.cyan("Testing provider connection...")).start();
                    try {
                        const { createProviderFromPreset, OllamaProvider } = await import("@phasezero/core");

                        if (llmConfig.provider === "ollama") {
                            // Ollama: run detailed health check
                            const ollamaProvider = new OllamaProvider({
                                baseUrl: llmConfig.baseUrl,
                                model: llmConfig.model,
                                timeoutMs: llmConfig.timeoutMs,
                            });

                            const health = await ollamaProvider.healthCheck();

                            if (!health.serverReachable) {
                                testSpinner.warn(chalk.yellow(
                                    `Ollama is not running at ${llmConfig.baseUrl}.\n` +
                                    `  ${chalk.gray("Start it with:")} ${chalk.white("ollama serve")}\n` +
                                    `  ${chalk.gray("The agent will work once Ollama is running.")}`,
                                ));
                            } else if (!health.requestedModelAvailable) {
                                testSpinner.warn(chalk.yellow(
                                    `Ollama is running but model "${llmConfig.model}" is not available.\n` +
                                    (health.modelsAvailable.length > 0
                                        ? `  ${chalk.gray("Available models:")} ${health.modelsAvailable.join(", ")}\n`
                                        : "") +
                                    `  ${chalk.gray("Pull it with:")} ${chalk.white(`ollama pull ${llmConfig.model}`)}`,
                                ));
                            } else {
                                // Server is up and model is available — do a live chat test
                                try {
                                    const res = await ollamaProvider.chat(
                                        [{ role: "user", content: "Say 'ok' if you can hear me." }],
                                    );
                                    if (res.choices?.[0]?.message?.content) {
                                        testSpinner.succeed(chalk.green(
                                            `Ollama is responding ✓  (model: ${llmConfig.model})`,
                                        ));
                                    } else {
                                        testSpinner.warn(chalk.yellow("Ollama responded but returned empty content"));
                                    }
                                } catch (chatErr: any) {
                                    testSpinner.warn(chalk.yellow(
                                        `Ollama chat test failed: ${chatErr.message || chatErr}`,
                                    ));
                                }
                            }
                        } else {
                            // Non-Ollama providers: simple chat test
                            const provider = createProviderFromPreset(llmConfig.provider, {
                                baseUrl: llmConfig.baseUrl,
                                apiKey: llmConfig.apiKey,
                                model: llmConfig.model,
                                timeoutMs: 15000,
                            });

                            const res = await provider.chat([{ role: "user", content: "hi" }]);
                            if (res.choices?.[0]?.message) {
                                testSpinner.succeed(chalk.green(`${llmConfig.provider} is responding correctly`));
                            } else {
                                testSpinner.warn(chalk.yellow(`${llmConfig.provider} returned an unexpected response`));
                            }
                        }
                    } catch (e: any) {
                        testSpinner.warn(chalk.yellow(`Connection check failed: ${e.message || e}`));
                    }
                }

                // ── Done! ──
                PhaseZeroDisplay.printOutput([
                    "Setup Complete.",
                    "",
                    "Next Steps:",
                    `1. Run agent: phasezero run "Analyze this project"`,
                    `2. Start dashboard: phasezero start`
                ].join("\n"));
            } catch (err: any) {
                if (err.isTtyError) {
                    console.error(chalk.red("\nInteractive mode requires a TTY. Use --non-interactive for scripts."));
                } else if (err.message?.includes("User force closed")) {
                    console.log(chalk.yellow("\n\nSetup cancelled."));
                } else {
                    console.error(chalk.red(`\nSetup failed: ${err.message || err}`));
                    if (process.argv.includes("--verbose")) {
                        console.error(err);
                    }
                }
                process.exitCode = 1;
            }
        });
}
