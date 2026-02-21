/**
 * CLI Program Context: versioning and global state.
 */
export type ProgramContext = {
    version: string;
    verbose: boolean;
};

export const VERSION = "0.2.0";

export function createProgramContext(): ProgramContext {
    return {
        version: VERSION,
        verbose: process.argv.includes("--verbose") || process.argv.includes("-v"),
    };
}
