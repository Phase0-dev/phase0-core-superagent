/**
 * CLI Program Context: versioning and global state.
 */
export type ProgramContext = {
    version: string;
    verbose: boolean;
};
export declare const VERSION = "0.2.0";
export declare function createProgramContext(): ProgramContext;
