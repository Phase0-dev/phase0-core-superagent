import type { PhaseZeroConfig } from "./schema.js";
/** State directory for global mutable data (config, caches). Default: ~/.phasezero */
export declare function resolveStateDir(): string;
/** Path to the main config file. When projectRoot is set, use project-local phasezero.json. */
export declare function resolveConfigPath(opts: {
    projectRoot?: string;
}): string;
/** Create default config object for a given project root. */
export declare function createDefaultConfig(projectRoot: string, existing?: Partial<PhaseZeroConfig>): PhaseZeroConfig;
