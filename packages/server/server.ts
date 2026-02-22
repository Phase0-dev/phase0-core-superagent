import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import type { RuntimeContext, BootstrapDiagnostic } from "@phasezero/core";
import {
    PhaseZeroConfig,
    createProviderFromPreset,
    createAgent,
    bootstrapRuntime,
    ensureAgentWorkspace,
} from "@phasezero/core";
import { setRuntime } from "./lib/runtime.js";

function getDirname() {
    try {
        return path.dirname(fileURLToPath(import.meta.url));
    } catch {
        return __dirname;
    }
}

/** Automatically kills any zombie process bound to the required port. */
function freePort(port: number) {
    console.log(`[PhaseZero] Checking if port ${port} is in use...`);
    try {
        if (process.platform === 'win32') {
            const output = execSync(`netstat -ano`).toString();
            let killed = false;
            for (const line of output.split(/\r?\n/)) {
                const parts = line.trim().split(/\s+/);
                // TCP    0.0.0.0:38789      0.0.0.0:0      LISTENING       1128
                if (parts.length >= 5 && parts[1].endsWith(`:${port}`)) {
                    const pid = parts[parts.length - 1];
                    if (pid && pid !== '0' && !isNaN(Number(pid))) {
                        console.log(`[PhaseZero] Terminating Node process tree (PID: ${pid}) holding port ${port}...`);
                        try {
                            execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
                            killed = true;
                        } catch (e) {
                            // Ignored if already killed
                        }
                    }
                }
            }
            if (killed) console.log(`[PhaseZero] Port ${port} successfully cleared.`);
        } else {
            execSync(`lsof -t -i:${port} | xargs kill -9 > /dev/null 2>&1`, { stdio: 'ignore' });
            console.log(`[PhaseZero] Port ${port} successfully cleared.`);
        }
    } catch (e) {
        // Ignored. Port is likely completely free, or we don't have permission.
    }
}

export async function startServer(config: PhaseZeroConfig & { projectRoot?: string }): Promise<void> {
    const dev = process.env.NODE_ENV !== "production";
    const port = config.server?.port || 38789;

    // Free the port to prevent EADDRINUSE errors from dangling past sessions
    freePort(port);

    // Package root is parent of 'dist' (where this file lives when compiled)
    const packageDir = path.resolve(getDirname(), "..");

    console.log(`[PhaseZero] Starting dashboard server from ${packageDir}...`);

    const app = next({
        dev,
        dir: packageDir,
        conf: {
            distDir: ".next",
        }
    });

    const handle = app.getRequestHandler();

    // Initialize runtime context for API routes
    const projectRoot = config.projectRoot || process.cwd();

    // Ensure workspace exists (creates .phasezero/ dirs if needed)
    try {
        await ensureAgentWorkspace({ dir: projectRoot, ensureBootstrapFiles: true });
    } catch (e) {
        console.warn("[PhaseZero] Workspace setup warning:", e);
    }

    // Create LLM provider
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

    // Bootstrap full RuntimeContext (skills, hooks, memory, policy, circuit breaker, etc.)
    let runtimeContext: RuntimeContext | undefined;
    if (llmProvider) {
        try {
            runtimeContext = await bootstrapRuntime(projectRoot, config, llmProvider);
            console.log(`[PhaseZero] Runtime bootstrapped: ${runtimeContext.skills.size} skills, ${runtimeContext.hooks.length} hooks loaded`);
        } catch (e) {
            console.warn("[PhaseZero] Runtime bootstrap warning (will run in degraded mode):", e);
        }
    }

    // Create Agent instance for use in API routes
    const agent = createAgent(projectRoot, config);

    setRuntime({
        config,
        llm: llmProvider,
        projectRoot,
        runtimeContext,
        agent,
    });

    await app.prepare();

    const server = createServer((req, res) => {
        const parsedUrl = parse(req.url!, true);
        const { pathname } = parsedUrl;

        // Custom API routes bypassing Next.js edge runtime separation
        if (pathname === "/api/system" && req.method === "GET") {
            const ctx = runtimeContext;
            const metrics = {
                projectRoot: projectRoot,
                config: config,
                skills: ctx ? Array.from(ctx.skills.values()).map(s => ({
                    id: s.id,
                    name: s.name,
                    description: s.description,
                    schema: s.schema
                })) : [],
                hooks: ctx ? ctx.hooks.map(h => ({
                    name: h.name,
                    event: h.event,
                    command: h.command,
                    timeoutMs: h.timeoutMs || 0,
                    blocking: h.blocking || false
                })) : [],
                diagnostics: ctx?.diagnostics || [],
                agentActive: !!agent,
            };

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store, max-age=0"
            });
            res.end(JSON.stringify(metrics));
            return;
        }

        if (pathname === "/api/chat" && req.method === "POST") {
            let bodyData = "";
            req.on("data", chunk => bodyData += chunk.toString());
            req.on("end", async () => {
                try {
                    const body = JSON.parse(bodyData);
                    const { messages, mode } = body;

                    const lastUserMsg = [...(messages || [])].reverse().find((m: any) => m.role === "user");
                    if (!lastUserMsg) {
                        res.writeHead(400, { "Content-Type": "application/json" });
                        res.end(JSON.stringify({ error: "No user message found" }));
                        return;
                    }

                    let userText = "";
                    if (lastUserMsg.parts && Array.isArray(lastUserMsg.parts)) {
                        userText = lastUserMsg.parts.filter((p: any) => p.type === "text").map((p: any) => p.text || "").join("");
                    } else if (typeof lastUserMsg.content === "string") {
                        userText = lastUserMsg.content;
                    }

                    if (!userText.trim()) {
                        res.writeHead(400, { "Content-Type": "application/json" });
                        res.end(JSON.stringify({ error: "Empty message" }));
                        return;
                    }

                    let prompt = userText;
                    if (mode && mode !== "general") {
                        const modeContexts: Record<string, string> = {
                            code: "[Code Mode] Focus on writing, reviewing, and optimizing code. Provide complete, working code examples. ",
                            debug: "[Debug Mode] Systematically analyze potential issues, suggest fixes, explain root causes step by step. ",
                            architect: "[Architect Mode] Focus on system design, architecture patterns, scalability, and best practices. ",
                        };
                        if (modeContexts[mode]) prompt = modeContexts[mode] + userText;
                    }

                    if (!agent) {
                        res.writeHead(503, { "Content-Type": "application/json" });
                        res.end(JSON.stringify({ error: "Agent not initialized." }));
                        return;
                    }

                    const sessionId = body.id || `dashboard-${Date.now()}`;
                    const result = await agent.run(prompt, { sessionId });

                    let responseText = result.ok ? (result.output || "(No output)") : `**Error:** ${result.error || "Unknown error"}\n\n_Execution tier: ${result.tier ?? "unknown"}_`;

                    res.writeHead(200, {
                        "Content-Type": "text/plain; charset=utf-8",
                        "X-Vercel-AI-Data-Stream": "v1",
                    });
                    res.write(`0:${JSON.stringify(responseText)}\n`);
                    res.write(`d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 0, completionTokens: 0 } })}\n`);
                    res.end();
                } catch (e: any) {
                    res.writeHead(500, { "Content-Type": "application/json" });
                    res.end(JSON.stringify({ error: `Agent execution failed: ${e.message}` }));
                }
            });
            return;
        }

        handle(req, res, parsedUrl);
    }).listen(port, () => {
        console.log(`\nPhaseZero Dashboard ready on http://localhost:${port}`);
        console.log(`Connected to project: ${projectRoot}`);
        if (runtimeContext) {
            const memOk = runtimeContext.diagnostics.filter((d: BootstrapDiagnostic) => d.subsystem === 'memory' && d.status === 'ok').length > 0;
            console.log(`Runtime: ${runtimeContext.skills.size} skills | ${runtimeContext.hooks.length} hooks | Memory: ${memOk ? 'OK' : 'Degraded'}`);
        }
        console.log();
    });

    // Graceful shutdown
    const cleanup = () => {
        console.log("\n[PhaseZero] Shutting down dashboard server...");
        server.close(() => {
            process.exit(0);
        });

        // Force close after 2 seconds if still hanging
        setTimeout(() => process.exit(0), 2000).unref();
    };

    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
}
