/**
 * Command: models — Manage LLM providers and models.
 *
 * Sub-commands:
 *   models list        — Show configured and available providers
 *   models test        — Test the current provider connection
 *   models discover    — Auto-discover models on Ollama/vLLM
 *   models set <id>    — Switch the active provider
 */
import { Command } from "commander";
// @ts-ignore
import chalk from "chalk";
// @ts-ignore
import ora from "ora";
import {
    loadConfig,
    writeConfig,
    resolveConfigPath,
    listProviderPresets,
    getProviderPreset,
    discoverOllamaModels,
    discoverVllmModels,
    createProviderFromPreset,
} from "@phasezero/core";

function statusBadge(ok: boolean): string {
    return ok ? chalk.green("● active") : chalk.gray("○ available");
}

export function registerModelsCommands(program: Command) {
    const modelsCmd = program
        .command("models")
        .description("Manage AI model providers and connections");

    // ── models list ──
    modelsCmd
        .command("list")
        .description("List all available providers and models")
        .action(async () => {
            const config = await loadConfig();
            const activeProvider = config.llm?.provider ?? "openai";
            const presets = listProviderPresets();

            console.log(chalk.bold.cyan("\n⚡ PhaseZero — Available Providers\n"));

            for (const preset of presets) {
                const isActive = preset.id === activeProvider;
                const badge = statusBadge(isActive);
                const keyStatus = preset.requiresApiKey
                    ? preset.envApiKeyVar && process.env[preset.envApiKeyVar]
                        ? chalk.green("key: env")
                        : config.llm?.apiKey && isActive
                            ? chalk.green("key: config")
                            : chalk.yellow("key: missing")
                    : chalk.gray("key: none needed");

                console.log(
                    `  ${badge}  ${chalk.bold(preset.name.padEnd(18))} ${chalk.gray(preset.id.padEnd(12))} ${keyStatus}`,
                );
                console.log(`         ${chalk.gray(preset.description)}`);

                if (isActive && config.llm?.model) {
                    console.log(`         ${chalk.white("Model: ")}${chalk.cyan(config.llm.model)}`);
                    console.log(`         ${chalk.white("URL:   ")}${chalk.gray(config.llm.baseUrl || preset.defaultBaseUrl)}`);
                }

                if (preset.models.length > 0) {
                    const modelList = preset.models.slice(0, 4).map((m) => m.id).join(", ");
                    const more = preset.models.length > 4 ? ` (+${preset.models.length - 4} more)` : "";
                    console.log(`         ${chalk.gray("Models: " + modelList + more)}`);
                }
                console.log();
            }

            console.log(chalk.gray("  Use 'phasezero models set <provider>' to switch providers."));
            console.log(chalk.gray("  Use 'phasezero models discover' to find local models.\n"));
        });

    // ── models set ──
    modelsCmd
        .command("set <provider>")
        .description("Switch the active LLM provider")
        .option("-m, --model <model>", "Model ID to use")
        .option("-k, --api-key <key>", "API key")
        .option("-u, --base-url <url>", "Custom base URL")
        .action(async (providerId: string, opts: any) => {
            const preset = getProviderPreset(providerId);

            // Allow custom provider IDs even without a preset
            const providerName = preset?.name ?? providerId;
            const baseUrl = opts.baseUrl || preset?.defaultBaseUrl || "";
            const model = opts.model || preset?.defaultModel || "";
            const apiKey = opts.apiKey || (preset?.envApiKeyVar ? process.env[preset.envApiKeyVar] : "") || "";

            if (preset?.requiresApiKey && !apiKey) {
                console.log(
                    chalk.yellow(
                        `\n⚠  ${providerName} requires an API key. Set ${preset.envApiKeyVar || ""} or use --api-key.\n`,
                    ),
                );
            }

            const configPath = resolveConfigPath({});
            const config = await loadConfig(configPath);

            config.llm = {
                provider: preset?.id ?? providerId,
                baseUrl,
                apiKey: apiKey || undefined,
                model,
            };

            await writeConfig(configPath, config);
            console.log(chalk.green(`\n✓ Switched to ${chalk.bold(providerName)}`));
            if (model) console.log(chalk.gray(`  Model: ${model}`));
            if (baseUrl) console.log(chalk.gray(`  URL:   ${baseUrl}`));
            console.log();
        });

    // ── models test ──
    modelsCmd
        .command("test")
        .description("Test connection to the active LLM provider")
        .action(async () => {
            const config = await loadConfig();
            const providerId = config.llm?.provider ?? "openai";
            const preset = getProviderPreset(providerId);

            console.log(chalk.bold.cyan(`\n⚡ Testing ${preset?.name ?? providerId}...\n`));

            const spinner = ora("Connecting...").start();
            try {
                const provider = createProviderFromPreset(providerId, {
                    apiKey: config.llm?.apiKey,
                    baseUrl: config.llm?.baseUrl,
                    model: config.llm?.model,
                    timeoutMs: config.llm?.timeoutMs,
                });

                if (!provider.isReady()) {
                    spinner.fail(chalk.red("Provider is not ready — missing API key or misconfigured."));
                    return;
                }

                // Quick test: send a minimal chat
                const result = await provider.chat([
                    { role: "user", content: "Reply with exactly: OK" },
                ]);

                if (result?.choices?.[0]?.message?.content) {
                    spinner.succeed(chalk.green("Connection successful!"));
                    console.log(chalk.gray(`  Response: "${result.choices[0].message.content.trim().slice(0, 80)}"`));
                    if (result.usage) {
                        console.log(
                            chalk.gray(
                                `  Tokens: ${result.usage.prompt_tokens} prompt + ${result.usage.completion_tokens} completion`,
                            ),
                        );
                    }
                } else {
                    spinner.warn(chalk.yellow("Response received but empty — check your model configuration."));
                }
            } catch (err: any) {
                spinner.fail(chalk.red(`Connection failed: ${err.message}`));
                if (providerId === "ollama") {
                    console.log(chalk.gray("\n  Tips:"));
                    console.log(chalk.gray("  • Is Ollama running? (ollama serve)"));
                    console.log(chalk.gray("  • Is the model downloaded? (ollama pull <model>)"));
                    console.log(chalk.gray(`  • Check the base URL: ${config.llm?.baseUrl || "http://127.0.0.1:11434/v1"}`));
                }
            }
            console.log();
        });

    // ── models discover ──
    modelsCmd
        .command("discover")
        .description("Auto-discover models on local providers (Ollama, vLLM)")
        .option("-p, --provider <id>", "Provider to discover (ollama|vllm)", "ollama")
        .option("-u, --url <url>", "Base URL override")
        .action(async (opts: any) => {
            const providerId = opts.provider?.toLowerCase() ?? "ollama";
            const preset = getProviderPreset(providerId);
            const baseUrl = opts.url || preset?.defaultBaseUrl;

            console.log(chalk.bold.cyan(`\n⚡ Discovering models on ${preset?.name ?? providerId}...\n`));

            const spinner = ora("Scanning...").start();

            let models: Array<{ id: string; name: string }> = [];
            try {
                if (providerId === "ollama") {
                    models = await discoverOllamaModels(baseUrl);
                } else if (providerId === "vllm") {
                    models = await discoverVllmModels(baseUrl);
                } else {
                    spinner.fail(chalk.red(`Discovery not supported for provider: ${providerId}`));
                    return;
                }
            } catch (err: any) {
                spinner.fail(chalk.red(`Discovery failed: ${err.message}`));
                return;
            }

            if (models.length === 0) {
                spinner.warn(chalk.yellow("No models found."));
                if (providerId === "ollama") {
                    console.log(chalk.gray("\n  Try:"));
                    console.log(chalk.gray("  • ollama pull qwen2.5-coder:7b"));
                    console.log(chalk.gray("  • ollama pull llama3.3:latest"));
                    console.log(chalk.gray("  • ollama pull deepseek-r1:latest\n"));
                }
                return;
            }

            spinner.succeed(chalk.green(`Found ${models.length} model(s):\n`));

            for (const m of models) {
                console.log(`  ${chalk.cyan("●")} ${chalk.bold(m.name || m.id)}  ${chalk.gray(`[${m.id}]`)}`);
            }

            console.log(chalk.gray(`\n  Use 'phasezero models set ${providerId} --model <model>' to select one.\n`));
        });
}
