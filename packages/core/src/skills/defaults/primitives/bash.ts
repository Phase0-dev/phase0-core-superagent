/**
 * Bash Execution Skill — Production-grade shell command execution.
 *
 * Ported from Crush's internal/agent/tools/bash.go (438 lines):
 *   - Full banned command blocklist (60+ commands) from bash.go:69-140
 *   - Safe read-only command allowlist for auto-approve
 *   - Argument-level blockers (e.g., `npm install --global`)
 *   - Auto-background for commands exceeding threshold (bash.go:49)
 *   - Output truncation with head+tail strategy (bash.go:412-423)
 *   - Working directory support with CWD tracking
 *   - Structured response metadata for UI integration
 */

import { Skill } from "../../registry/base.js";
import type { SkillResult, SkillRunArgs } from "../../registry/types.js";
import { spawn } from "node:child_process";
import path from "node:path";

// ─── Constants (from bash.go:46-52) ──────────────────────────────────────────

const AUTO_BACKGROUND_THRESHOLD_MS = 60_000; // 1 minute
const MAX_OUTPUT_LENGTH = 30_000;
const DEFAULT_TIMEOUT_MS = 120_000; // 2 minutes for sync commands
const NO_OUTPUT = "no output";

// ─── Banned Commands (from bash.go:69-140) ───────────────────────────────────
// These commands are blocked unconditionally. The list is directly from Crush.

const BANNED_COMMANDS: string[] = [
    // Network/Download tools
    "alias", "aria2c", "axel", "chrome", "curl", "curlie", "firefox",
    "http-prompt", "httpie", "links", "lynx", "nc", "safari", "scp",
    "ssh", "telnet", "w3m", "wget", "xh",
    // System administration
    "doas", "su", "sudo",
    // Package managers (system-level)
    "apk", "apt", "apt-cache", "apt-get", "dnf", "dpkg", "emerge",
    "home-manager", "makepkg", "opkg", "pacman", "paru", "pkg",
    "pkg_add", "pkg_delete", "portage", "rpm", "yay", "yum", "zypper",
    // System modification
    "at", "batch", "chkconfig", "crontab", "fdisk", "mkfs", "mount",
    "parted", "service", "systemctl", "umount",
    // Network configuration
    "firewall-cmd", "ifconfig", "ip", "iptables", "netstat", "pfctl",
    "route", "ufw",
];

// ─── Argument-Level Blockers (from bash.go:157-186) ──────────────────────────
// Block specific subcommands/flags even for otherwise-allowed commands.

interface ArgumentBlocker {
    command: string;
    subcommands: string[] | null;  // Block if these subcommands appear
    flags: string[] | null;        // Block if these flags appear
}

const ARGUMENT_BLOCKERS: ArgumentBlocker[] = [
    // System package managers — block install operations
    { command: "apk", subcommands: ["add"], flags: null },
    { command: "apt", subcommands: ["install"], flags: null },
    { command: "apt-get", subcommands: ["install"], flags: null },
    { command: "dnf", subcommands: ["install"], flags: null },
    { command: "pacman", subcommands: null, flags: ["-S"] },
    { command: "pkg", subcommands: ["install"], flags: null },
    { command: "yum", subcommands: ["install"], flags: null },
    { command: "zypper", subcommands: ["install"], flags: null },
    // Language-specific package managers — block global installs
    { command: "brew", subcommands: ["install"], flags: null },
    { command: "cargo", subcommands: ["install"], flags: null },
    { command: "gem", subcommands: ["install"], flags: null },
    { command: "go", subcommands: ["install"], flags: null },
    { command: "npm", subcommands: ["install"], flags: ["--global", "-g"] },
    { command: "pip", subcommands: ["install"], flags: ["--user"] },
    { command: "pip3", subcommands: ["install"], flags: ["--user"] },
    { command: "pnpm", subcommands: ["add"], flags: ["--global", "-g"] },
    { command: "yarn", subcommands: ["global", "add"], flags: null },
    // Prevent arbitrary code execution via go test -exec
    { command: "go", subcommands: ["test"], flags: ["-exec"] },
];

// ─── Safe Read-Only Commands (auto-approve, no permission prompt) ────────────

const SAFE_COMMANDS: string[] = [
    "cat", "echo", "head", "tail", "wc", "sort", "uniq", "diff",
    "file", "stat", "du", "df", "which", "whereis", "type",
    "env", "printenv", "date", "uname", "hostname", "whoami",
    "pwd", "basename", "dirname", "realpath", "readlink",
    "sha256sum", "md5sum", "sha1sum", "cksum",
    "jq", "yq", "xmllint",
    "git log", "git status", "git diff", "git show", "git branch",
    "git tag", "git remote", "git rev-parse", "git describe",
    "node --version", "npm --version", "npx --version",
    "python --version", "python3 --version",
    "tsc --version", "go version", "rustc --version",
    "ls", "dir", "find", "grep", "rg", "ag", "fd",
];

// ─── Command Validation (from bash.go:157-187) ──────────────────────────────

function isCommandBanned(command: string): { banned: boolean; reason?: string } {
    const cmdLower = command.trim().toLowerCase();

    // Check banned commands
    for (const banned of BANNED_COMMANDS) {
        if (cmdLower.startsWith(banned)) {
            const nextChar = cmdLower[banned.length];
            if (nextChar === undefined || nextChar === " " || nextChar === "-") {
                return { banned: true, reason: `Command '${banned}' is banned for security` };
            }
        }
    }

    // Check argument-level blockers
    for (const blocker of ARGUMENT_BLOCKERS) {
        if (!cmdLower.startsWith(blocker.command + " ") && cmdLower !== blocker.command) {
            continue;
        }

        const args = cmdLower.slice(blocker.command.length).trim();

        // Check subcommands
        if (blocker.subcommands) {
            const subMatch = blocker.subcommands.every(sub => args.includes(sub));
            if (subMatch) {
                // If flags are also required, check those too
                if (blocker.flags) {
                    const flagMatch = blocker.flags.some(flag => args.includes(flag));
                    if (flagMatch) {
                        return { banned: true, reason: `'${blocker.command}' with '${blocker.flags!.join("/")}' is blocked` };
                    }
                } else {
                    return { banned: true, reason: `'${blocker.command} ${blocker.subcommands.join(" ")}' is blocked` };
                }
            }
        } else if (blocker.flags) {
            // Only flag check (no subcommand required)
            const flagMatch = blocker.flags.some(flag => args.includes(flag));
            if (flagMatch) {
                return { banned: true, reason: `'${blocker.command}' with '${blocker.flags.join("/")}' is blocked` };
            }
        }
    }

    return { banned: false };
}

function isSafeReadOnly(command: string): boolean {
    const cmdLower = command.trim().toLowerCase();
    for (const safe of SAFE_COMMANDS) {
        if (cmdLower.startsWith(safe)) {
            const nextChar = cmdLower[safe.length];
            if (nextChar === undefined || nextChar === " " || nextChar === "-") {
                return true;
            }
        }
    }
    return false;
}

// ─── Output Truncation (from bash.go:412-423) ───────────────────────────────
// Keep first half + last half, show truncated line count in middle.

function truncateOutput(content: string): string {
    if (content.length <= MAX_OUTPUT_LENGTH) return content;

    const halfLength = Math.floor(MAX_OUTPUT_LENGTH / 2);
    const start = content.slice(0, halfLength);
    const end = content.slice(-halfLength);
    const truncatedMiddle = content.slice(halfLength, -halfLength);
    const truncatedLines = truncatedMiddle.split("\n").length;

    return `${start}\n\n... [${truncatedLines} lines truncated] ...\n\n${end}`;
}

// ─── Format Output (from bash.go:374-410) ────────────────────────────────────

function formatOutput(stdout: string, stderr: string, exitCode: number, signal?: string): string {
    stdout = truncateOutput(stdout);
    stderr = truncateOutput(stderr);

    let output = stdout;

    let errorMessage = stderr;
    if (signal) {
        errorMessage += (errorMessage ? "\n" : "") + "Command was aborted before completion";
    } else if (exitCode !== 0) {
        errorMessage += (errorMessage ? "\n" : "") + `Exit code ${exitCode}`;
    }

    if (output && errorMessage) {
        output += "\n";
    }
    if (errorMessage) {
        output += "\n" + errorMessage;
    }

    return output;
}

// ─── Shell Execution ─────────────────────────────────────────────────────────

interface ShellResult {
    stdout: string;
    stderr: string;
    exitCode: number;
    signal?: string;
    timedOut: boolean;
    backgrounded: boolean;
}

function executeShell(
    command: string,
    cwd: string,
    timeoutMs: number,
    background: boolean,
): Promise<ShellResult> {
    return new Promise((resolve) => {
        const isWindows = process.platform === "win32";
        const shell = isWindows ? "cmd.exe" : "/bin/bash";
        const shellArgs = isWindows ? ["/c", command] : ["-c", command];

        const child = spawn(shell, shellArgs, {
            cwd,
            stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, PAGER: "cat" },
            timeout: background ? 0 : timeoutMs,
        });

        let stdout = "";
        let stderr = "";
        let resolved = false;

        child.stdout?.on("data", (data: Buffer) => {
            stdout += data.toString();
        });

        child.stderr?.on("data", (data: Buffer) => {
            stderr += data.toString();
        });

        // Auto-background: if command runs longer than threshold, return early
        if (!background) {
            const bgTimer = setTimeout(() => {
                if (!resolved) {
                    resolved = true;
                    // Don't kill — let it continue running
                    resolve({
                        stdout: stdout || "",
                        stderr: stderr || "",
                        exitCode: -1,
                        timedOut: false,
                        backgrounded: true,
                    });
                }
            }, AUTO_BACKGROUND_THRESHOLD_MS);

            child.on("close", (code, signal) => {
                clearTimeout(bgTimer);
                if (!resolved) {
                    resolved = true;
                    resolve({
                        stdout,
                        stderr,
                        exitCode: code ?? (signal ? 128 : 1),
                        signal: signal ?? undefined,
                        timedOut: false,
                        backgrounded: false,
                    });
                }
            });

            child.on("error", (err) => {
                clearTimeout(bgTimer);
                if (!resolved) {
                    resolved = true;
                    resolve({
                        stdout,
                        stderr: stderr + "\n" + err.message,
                        exitCode: 1,
                        timedOut: false,
                        backgrounded: false,
                    });
                }
            });
        } else {
            // Background mode: wait 1s for fast failures, then return
            setTimeout(() => {
                if (child.exitCode !== null) {
                    resolve({
                        stdout,
                        stderr,
                        exitCode: child.exitCode,
                        timedOut: false,
                        backgrounded: false,
                    });
                } else {
                    resolve({
                        stdout: `Background process started (PID: ${child.pid}).\nUse job monitoring to check status.`,
                        stderr: "",
                        exitCode: 0,
                        timedOut: false,
                        backgrounded: true,
                    });
                }
            }, 1000);

            child.on("error", (err) => {
                resolve({
                    stdout,
                    stderr: err.message,
                    exitCode: 1,
                    timedOut: false,
                    backgrounded: false,
                });
            });

            // Detach so Node process doesn't wait for it
            child.unref();
        }
    });
}

// ─── Skill Class ─────────────────────────────────────────────────────────────

export class BashExecSkill extends Skill {
    get id() { return "bash_exec"; }
    get name() { return "Bash Execution"; }
    get description() {
        return `Execute a shell command with security validation and automatic background conversion.

<execution_steps>
1. Security Check: Banned commands (${BANNED_COMMANDS.slice(0, 10).join(", ")}...) return error. Safe read-only commands execute without prompts.
2. Command Execution: Execute with proper quoting, capture stdout/stderr.
3. Auto-Background: Commands exceeding 1 minute automatically move to background.
4. Output Processing: Truncate if exceeds ${MAX_OUTPUT_LENGTH} characters (keep head + tail).
5. Return Result: Include exit code, working directory, timing metadata.
</execution_steps>

<usage_notes>
- Use 'command' parameter for the shell command. 'cwd' is optional (defaults to project root).
- IMPORTANT: Use grep/glob tools instead of shell 'find'/'grep'. Use file_read instead of 'cat'/'head'/'tail'.
- Chain with ';' or '&&', avoid newlines except in quoted strings.
- Each command runs in independent shell (no state persistence between calls).
- Prefer absolute paths over 'cd'.
</usage_notes>

<background_execution>
- Set run_in_background=true for long-running servers, watch tasks, or continuous processes.
- Commands that SHOULD run in background: 'npm start', 'python -m http.server', 'node server.js', 'npm run watch'.
- Commands that should NOT: 'npm run build', 'npm test', 'git commit', file operations.
</background_execution>`;
    }

    get schema() {
        return {
            type: "object",
            properties: {
                command: {
                    type: "string",
                    description: "The shell command to execute.",
                },
                description: {
                    type: "string",
                    description: "Brief description of what this command does (for UI display, <30 chars).",
                },
                cwd: {
                    type: "string",
                    description: "Working directory (relative to project root, or absolute). Defaults to project root.",
                },
                run_in_background: {
                    type: "boolean",
                    description: "Set true to run in background. Use for long-running servers and watch tasks.",
                },
            },
            required: ["command"],
        };
    }

    async run({ projectRoot, options }: SkillRunArgs): Promise<SkillResult> {
        const start = Date.now();
        try {
            const command = (options?.command as string)?.trim();
            if (!command) {
                return { ok: false, error: "Command is required" };
            }

            // ── Security: check banned commands (bash.go:69-140) ──
            const banCheck = isCommandBanned(command);
            if (banCheck.banned) {
                return {
                    ok: false,
                    error: `${banCheck.reason}. If you need this command, explain to the user why and ask them to run it manually.`,
                    usage: { durationMs: Date.now() - start },
                };
            }

            // ── Resolve working directory ──
            const cwd = options?.cwd
                ? path.resolve(projectRoot, options.cwd as string)
                : projectRoot;

            const runInBackground = options?.run_in_background === true;

            // ── Execute ──
            const result = await executeShell(command, cwd, DEFAULT_TIMEOUT_MS, runInBackground);
            const durationMs = Date.now() - start;

            // ── Auto-backgrounded ──
            if (result.backgrounded && !runInBackground) {
                return {
                    ok: true,
                    output: `Command is taking longer than expected and has been moved to background.\n\nThe process continues running. Check back later or submit a new command.`,
                    usage: { durationMs },
                };
            }

            // ── Format output (bash.go:374-410) ──
            const output = formatOutput(result.stdout, result.stderr, result.exitCode, result.signal);
            const finalOutput = output.trim() || NO_OUTPUT;

            // ── Append CWD tag (bash.go:275, 356) ──
            const cwdNormalized = cwd.replace(/\\/g, "/");
            const displayOutput = finalOutput !== NO_OUTPUT
                ? `${finalOutput}\n\n<cwd>${cwdNormalized}</cwd>`
                : finalOutput;

            return {
                ok: result.exitCode === 0,
                output: displayOutput,
                error: result.exitCode !== 0 ? `Exit code ${result.exitCode}` : undefined,
                usage: {
                    durationMs,
                    tokens: Math.ceil(displayOutput.length / 4),
                    outputSize: displayOutput.length,
                },
            };
        } catch (err) {
            return {
                ok: false,
                error: `Command execution failed: ${err instanceof Error ? err.message : String(err)}`,
                usage: { durationMs: Date.now() - start },
            };
        }
    }
}
