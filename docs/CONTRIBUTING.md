# Contributing to PhaseZero

Thank you for your interest in contributing to PhaseZero! We aim to build a modular, high-performance, and local-first AI agent runtime that empowers developers.

## Development Setup

1.  **Prerequisites**:
    -   Node.js 18 or higher.
    -   Git.
2.  **Clone & Install**:
    ```bash
    git clone https://github.com/JonnyCodes123/InnovateQA_D_Drive.git
    cd PhaseZero/phasezero
    npm install
    ```
3.  **Build**:
    ```bash
    npm run build
    ```

## Project Structure

-   `core/`: The heart of the agent runtime.
    -   `agent/`: Agent loops, memory, context logic.
    -   `llm/`: LLM provider interfaces (OpenAI, etc.).
    -   `skills/`: Tool definitions and the `Skill` SDK.
    -   `config/`: Configuration schemas and I/O.
-   `cli/`: Command-line interface entry points.
-   `server/`: Local configuration server.
-   `extensions/`: IDE integrations (VS Code).

## Adding a New Skill

1.  Create a new file in `core/skills/` (e.g., `my-new-skill.ts`) or as an external plugin in `~/.phasezero/skills/`.
2.  Extend the `Skill` class:
    ```typescript
    import { Skill } from "./skill.js";

    export class MySkill extends Skill {
      get id() { return "my-skill"; }
      get name() { return "My Skill"; }
      get description() { return "Does something amazing."; }
      get schema() {
        return {
          type: "object",
          properties: {
             input: { type: "string" }
          },
          required: ["input"]
        };
      }
      async run(args) {
        // Implementation
        return { ok: true, output: "Done!" };
      }
    }
    ```
3.  Directly exporting a `SkillDescriptor` is also supported but class-based is preferred for stronger typing.

## Running Tests

(Use `npm test` once test suite is fully configured)

## Code Style

-   We use `prettier` and `eslint`.
-   Please ensure `npm run build` passes before submitting a PR.
