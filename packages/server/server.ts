import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PhaseZeroConfig, createProviderFromPreset } from "@phasezero/core";
import { setRuntime } from "./lib/runtime.js";

function getDirname() {
    try {
        return path.dirname(fileURLToPath(import.meta.url));
    } catch {
        return __dirname;
    }
}

export async function startServer(config: PhaseZeroConfig & { projectRoot?: string }): Promise<void> {
    const dev = process.env.NODE_ENV !== "production";

    // Package root is parent of 'dist' (where this file lives when compiled)
    // Or current directory if running ts-node from src (unlikely in prod)
    const packageDir = path.resolve(getDirname(), "..");

    console.log(`[PhaseZero] Starting dashboard server from ${packageDir}...`);

    const app = next({
        dev,
        dir: packageDir,
        conf: {
            distDir: ".next",
            // Ensure we don't try to build if not needed, but custom server handles it
        }
    });

    const handle = app.getRequestHandler();

    // Initialize runtime context for API routes
    const projectRoot = config.projectRoot || process.cwd();

    let llmProvider = null;
    if (config.llm?.provider) {
        try {
            llmProvider = createProviderFromPreset(config.llm.provider, {
                apiKey: config.llm.apiKey,
                baseUrl: config.llm.baseUrl,
                model: config.llm.model,
                timeoutMs: config.llm.timeoutMs
            });
        } catch (e) {
            console.warn("[PhaseZero] Failed to initialize LLM provider for dashboard:", e);
        }
    }

    setRuntime({
        config,
        llm: llmProvider,
        projectRoot
    });

    await app.prepare();

    const port = config.server?.port || 3000;

    createServer((req, res) => {
        const parsedUrl = parse(req.url!, true);
        handle(req, res, parsedUrl);
    }).listen(port, () => {
        console.log(`\n🚀 PhaseZero Dashboard ready on http://localhost:${port}`);
        console.log(`📡 Connected to project: ${projectRoot}\n`);
    });
}
