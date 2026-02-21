import type { PhaseZeroConfig, LLMProvider } from "@phasezero/core";
import type { RuntimeContext } from "@phasezero/core";
import { Agent } from "@phasezero/core";

export interface PhaseZeroRuntime {
    config: PhaseZeroConfig;
    llm: LLMProvider | null;
    projectRoot: string;
    /** Full RuntimeContext from bootstrapRuntime() — available after server init. */
    runtimeContext?: RuntimeContext;
    /** Pre-configured Agent instance for the project. */
    agent?: Agent;
}

// Global runtime module-level variable
let globalRuntime: PhaseZeroRuntime | null = null;

export function setRuntime(r: PhaseZeroRuntime) {
    globalRuntime = r;
}

export function getRuntime(): PhaseZeroRuntime {
    if (!globalRuntime) {
        throw new Error("PhaseZero runtime not initialized. Please run via 'phasezero start'.");
    }
    return globalRuntime;
}
