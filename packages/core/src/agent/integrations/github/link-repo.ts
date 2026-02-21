/**
 * GitHub link: store repo URL in config. Used by UI and link-project.
 * No API calls in scaffold; just config wiring.
 */
import type { PhaseZeroConfig } from "../../../config/schema.js";

export function setGithubRepo(config: PhaseZeroConfig, repoUrl: string): PhaseZeroConfig {
  return { ...config, githubRepo: repoUrl.trim() };
}

export function getGithubRepo(config: PhaseZeroConfig): string {
  return config.githubRepo ?? "";
}
