/**
 * PhaseZero Display Engine.
 * Enforces strict cyber-technical aesthetic and monochrome color scheme.
 */

import chalk from "chalk";
import ora from "ora";

// ─── Constants ───────────────────────────────────────────────────────────────

const ASCII_BANNER = `
██████╗░██╗░░██╗░█████╗░░██████╗███████╗░█████╗░
██╔══██╗██║░░██║██╔══██╗██╔════╝██╔════╝██╔══██╗
██████╔╝███████║███████║╚█████╗░█████╗░░██║░░██║
██╔═══╝░██╔══██║██╔══██║░╚═══██╗██╔══╝░░██║░░██║
██║░░░░░██║░░██║██║░░██║██████╔╝███████╗╚█████╔╝
╚═╝░░░░░╚═╝░░╚═╝╚═╝░░╚═╝╚═════╝░╚══════╝░╚════╝░
`;

// Monochrome / Technical Palette
const C = {
    primary: chalk.white.bold,
    secondary: chalk.gray,
    accent: chalk.white, // Pure white for high value data
    error: chalk.white.bgRed.bold, // High contrast alarm
    header: chalk.white.bold,
    border: chalk.gray,
};

// Gradient logic for rainbow effect
function getGradientColor(str: string, index: number, total: number) {
    const r = Math.floor(Math.sin((index / total) * Math.PI + 0) * 127 + 128);
    const g = Math.floor(Math.sin((index / total) * Math.PI + 2) * 127 + 128);
    const b = Math.floor(Math.sin((index / total) * Math.PI + 4) * 127 + 128);
    return chalk.rgb(r, g, b)(str);
}

function renderRainbowBanner() {
    const lines = ASCII_BANNER.split('\n').filter(l => l.length > 0);
    // Determine 0 char positions to color green
    lines.forEach((line, lineIndex) => {
        let coloredLine = '';
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '0') {
                coloredLine += chalk.green(char);
            } else {
                coloredLine += getGradientColor(char, i, line.length);
            }
        }
        console.log(coloredLine);
    });
}

// ─── Display Engine ──────────────────────────────────────────────────────────

export class PhaseZeroDisplay {
    /**
     * Render the mandatory strict boot sequence.
     */
    static async renderBootSequence(): Promise<void> {
        console.clear();
        renderRainbowBanner();

        // Simulate boot delay for effect (technical aesthetic)
        const steps = [
            "[ PhaseZero Core Initialized ]",
            "[ Cognitive Engine: ONLINE ]",
            "[ Operational State: STABLE ]",
            "[ Mode: COMMAND_INTERFACE ]",
        ];

        for (const step of steps) {
            await new Promise((r) => setTimeout(r, 100)); // Precise timing
            console.log(C.secondary(step));
        }

        console.log(C.primary("[ Awaiting Input... ]"));
        console.log(C.border("=".repeat(60)));
        console.log("");
    }

    /**
     * Render a section header in the strict format.
     */
    static printSection(title: string, content?: string): void {
        console.log(C.primary(`> ${title.toUpperCase()}:`));
        if (content) {
            console.log(C.secondary(content));
        }
        console.log("");
    }

    static printAnalysis(text: string): void {
        this.printSection("ANALYSIS", text);
    }

    static printPlan(steps: string[]): void {
        console.log(C.primary("> EXECUTION PLAN:"));
        steps.forEach((s, i) => {
            const idx = (i + 1).toString().padStart(2, "0");
            console.log(C.secondary(`[${idx}] ${s}`));
        });
        console.log("");
    }

    static printOutput(text: string): void {
        console.log(C.primary("> OUTPUT:"));
        console.log(C.accent(text));
        console.log("");
    }

    static printError(error: string, reason?: string): void {
        console.log(C.error(" > ERROR: OPERATION ABORTED "));
        console.log(C.primary(` > REASON: ${error}`));
        if (reason) {
            console.log(C.secondary(` > DETAILS: ${reason}`));
        }
        console.log("");
    }

    static printFailsafe(reason: string): void {
        console.log(C.error(" > ERROR: OPERATION NOT PERMITTED "));
        console.log(C.primary(" > REASON: POLICY CONSTRAINT"));
        console.log(C.secondary(` > STATUS: ABORTED (${reason})`));
        console.log("");
    }

    static getBanner(): string {
        return C.primary(ASCII_BANNER);
    }
}
