import { Command } from "commander";
import { PhaseZeroDisplay } from "../../ui/display.js";

// Basic UI commands that manipulate the CLI state or render static content
export function registerDashboardCommands(program: Command) {

    program
        .command("render-chat")
        .description("Displays structured session chat history with markdown formatting")
        .argument("[session-id]", "Specific session to render")
        .action(async (sessionId) => {
            PhaseZeroDisplay.printSection("DASHBOARD", "Rendering chat history...");
            // TODO: Hook into session store to fetch and render
            PhaseZeroDisplay.printOutput("(Chat history rendering not fully implemented yet - requires specific session ID)");
        });

    program
        .command("render-md-output")
        .description("Converts outputs into markdown blocks for visual clarity")
        .argument("<file>", "File to render")
        .action(async (file) => {
            // Mock for now
            PhaseZeroDisplay.printSection("DASHBOARD", `Rendering markdown for ${file}...`);
        });

    program
        .command("clear-chat")
        .description("Clears chat interface session while preserving memory")
        .action(() => {
            console.clear();
            PhaseZeroDisplay.renderBootSequence();
            PhaseZeroDisplay.printOutput("Console cleared. Memory preserved.");
        });
}
