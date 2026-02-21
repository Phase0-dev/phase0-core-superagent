/**
 * Program Builder: Constructs the Commander program.
 * Registers all categorized commands: Build, Analysis, Strategy, Autonomous, Memory, System, Dashboard, Advanced.
 */
import { Command } from "commander";
import { createProgramContext } from "./context.js";
import { configureHelp } from "./help.js";

// Legacy / specific commands
import { registerSetupCommand } from "./commands/setup.js";
import { registerInteractiveCommand } from "./commands/interactive.js";
import { registerDoctorCommand } from "./commands/doctor.js";

// New categorized modules
import { registerBuildCommands } from "./commands/build.js";
import { registerAnalysisCommands } from "./commands/analysis.js";
import { registerStrategyCommands } from "./commands/strategy.js";
import { registerAutonomousCommands } from "./commands/autonomous.js";
import { registerMemoryCommands } from "./commands/memory.js";
import { registerSystemCommands } from "./commands/system.js";
import { registerDashboardCommands } from "./commands/dashboard.js";
import { registerAdvancedCommands } from "./commands/advanced.js";
import { registerServerCommands } from "./commands/server.js";

export function buildProgram(): Command {
    const program = new Command();
    const ctx = createProgramContext();

    configureHelp(program, ctx);

    // 1. Core Setup & Boot
    registerSetupCommand(program);
    registerInteractiveCommand(program); // "run" or "interactive"

    // 2. System & Diagnostics
    registerSystemCommands(program);
    registerDoctorCommand(program);

    // 3. Functional Categories (Semantic Dispatch)
    // 3. Functional Categories (Semantic Dispatch)
    registerBuildCommands(program);
    registerAnalysisCommands(program);
    registerStrategyCommands(program);
    registerAutonomousCommands(program);
    registerMemoryCommands(program);
    registerDashboardCommands(program);
    registerAdvancedCommands(program);
    registerServerCommands(program);

    // Global settings
    program.option("--verbose", "Show detailed tool call logs");

    return program;
}
