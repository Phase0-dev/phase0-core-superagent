/**
 * Bootstrap cycle: runs a minimal agent health check to verify the runtime is operational.
 * Used during setup to confirm the agent can respond.
 */

export async function runBootstrapCycle(projectRoot: string): Promise<void> {
  const { createAgent } = await import("./agent.js");
  const { loadConfig } = await import("../config/io.js");
  const { resolveConfigPath } = await import("../config/paths.js");

  const configPath = resolveConfigPath({ projectRoot });
  const config = await loadConfig(configPath);

  const agent = createAgent(projectRoot, config);
  const result = await agent.run(
    "System bootstrap: confirm you are operational. Reply with a brief status.",
    { sessionId: "bootstrap", forceTier: 0 },
  );

  if (!result.ok) {
    throw new Error(result.error || "Bootstrap check failed");
  }
}
