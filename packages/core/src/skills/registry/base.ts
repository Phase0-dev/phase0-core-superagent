
import type { SkillDescriptor, SkillRunArgs, SkillResult } from "./types.js";

/**
 * Base class for all PhaseZero skills.
 * Provides a structured way to define schema, description, and execution logic.
 */
export abstract class Skill {
    /**
     * Unique identifier for the skill (e.g., "code-generation").
     */
    abstract get id(): string;

    /**
     * Human-readable name (e.g., "Code Generation").
     */
    abstract get name(): string;

    /**
     * Detailed description for the agent.
     */
    abstract get description(): string;

    /**
     * JSON Schema for the tool's input.
     * This is critical for the LLM to understand how to call the tool.
     */
    abstract get schema(): Record<string, unknown>;

    /**
     * Execute the skill logic.
     */
    abstract run(args: SkillRunArgs): Promise<SkillResult>;

    /**
     * Convert to the descriptor format used by the runtime.
     */
    toDescriptor(): SkillDescriptor {
        return {
            id: this.id,
            name: this.name,
            description: this.description,
            schema: this.schema as import("./types.js").SkillInputSchema | undefined,
            run: this.run.bind(this),
        };
    }
}
