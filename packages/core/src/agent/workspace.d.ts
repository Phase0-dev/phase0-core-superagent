export declare const DEFAULT_AGENTS_FILENAME = "AGENTS.md";
export declare const DEFAULT_SOUL_FILENAME = "SOUL.md";
export declare const DEFAULT_TOOLS_FILENAME = "TOOLS.md";
export declare const DEFAULT_IDENTITY_FILENAME = "IDENTITY.md";
export declare const DEFAULT_USER_FILENAME = "USER.md";
export declare const DEFAULT_HEARTBEAT_FILENAME = "HEARTBEAT.md";
export declare const DEFAULT_BOOTSTRAP_FILENAME = "BOOTSTRAP.md";
export type EnsureAgentWorkspaceResult = {
    dir: string;
    agentsPath?: string;
    soulPath?: string;
    toolsPath?: string;
    identityPath?: string;
    userPath?: string;
    heartbeatPath?: string;
    bootstrapPath?: string;
};
/**
 * Ensure agent workspace exists and bootstrap files are present (Open Claw one-to-one behavior).
 * Writes AGENTS.md, SOUL.md, TOOLS.md, IDENTITY.md, USER.md, HEARTBEAT.md, and BOOTSTRAP.md
 * only when missing; updates .phasezero/workspace-state.json; runs git init for brand-new dirs.
 */
export declare function ensureAgentWorkspace(params?: {
    dir?: string;
    ensureBootstrapFiles?: boolean;
}): Promise<EnsureAgentWorkspaceResult>;
export declare function isWorkspaceOnboardingCompleted(dir: string): Promise<boolean>;
/** Mark workspace onboarding as complete (e.g. after bootstrap cycle). */
export declare function markWorkspaceOnboardingComplete(dir: string): Promise<void>;
