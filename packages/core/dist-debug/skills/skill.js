/**
 * Base class for all PhaseZero skills.
 * Provides a structured way to define schema, description, and execution logic.
 */
export class Skill {
    /**
     * Convert to the descriptor format used by the runtime.
     */
    toDescriptor() {
        return {
            id: this.id,
            name: this.name,
            description: this.description,
            run: this.run.bind(this),
            // TODO: Add schema to descriptor when runtime supports it fully
        };
    }
}
//# sourceMappingURL=skill.js.map