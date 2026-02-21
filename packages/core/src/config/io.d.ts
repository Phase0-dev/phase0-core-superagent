import { type PhaseZeroConfig } from "./schema.js";
export type { PhaseZeroConfig } from "./schema.js";
/** Load config from path. Creates state dir and default config file if missing. */
export declare function loadConfig(configPath?: string): Promise<PhaseZeroConfig>;
/** Write config to path. Ensures parent directory exists. */
export declare function writeConfig(configPath: string, config: PhaseZeroConfig): Promise<void>;
