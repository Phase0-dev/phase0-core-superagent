/**
 * Agent workspace bootstrap: same one-to-one logic as Open Claw.
 * Creates AGENTS.md, SOUL.md, TOOLS.md, IDENTITY.md, USER.md, HEARTBEAT.md, BOOTSTRAP.md
 * only when missing; tracks state in .phasezero/workspace-state.json; optionally git init.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { getTemplate, getWorkspaceTemplateNames } from "./templates.js";
const WORKSPACE_STATE_DIRNAME = ".phasezero";
const WORKSPACE_STATE_FILENAME = "workspace-state.json";
const WORKSPACE_STATE_VERSION = 1;
export const DEFAULT_AGENTS_FILENAME = "AGENTS.md";
export const DEFAULT_SOUL_FILENAME = "SOUL.md";
export const DEFAULT_TOOLS_FILENAME = "TOOLS.md";
export const DEFAULT_IDENTITY_FILENAME = "IDENTITY.md";
export const DEFAULT_USER_FILENAME = "USER.md";
export const DEFAULT_HEARTBEAT_FILENAME = "HEARTBEAT.md";
export const DEFAULT_BOOTSTRAP_FILENAME = "BOOTSTRAP.md";
function resolveWorkspaceStatePath(dir) {
    return path.join(dir, WORKSPACE_STATE_DIRNAME, WORKSPACE_STATE_FILENAME);
}
function parseWorkspaceOnboardingState(raw) {
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") {
            return null;
        }
        return {
            version: WORKSPACE_STATE_VERSION,
            bootstrapSeededAt: typeof parsed.bootstrapSeededAt === "string" ? parsed.bootstrapSeededAt : undefined,
            onboardingCompletedAt: typeof parsed.onboardingCompletedAt === "string" ? parsed.onboardingCompletedAt : undefined,
        };
    }
    catch {
        return null;
    }
}
async function readWorkspaceOnboardingState(statePath) {
    try {
        const raw = await fs.readFile(statePath, "utf-8");
        return (parseWorkspaceOnboardingState(raw) ?? {
            version: WORKSPACE_STATE_VERSION,
        });
    }
    catch (err) {
        const anyErr = err;
        if (anyErr.code !== "ENOENT") {
            throw err;
        }
        return {
            version: WORKSPACE_STATE_VERSION,
        };
    }
}
async function writeWorkspaceOnboardingState(statePath, state) {
    await fs.mkdir(path.dirname(statePath), { recursive: true });
    const payload = `${JSON.stringify(state, null, 2)}\n`;
    const tmpPath = `${statePath}.tmp-${process.pid}-${Date.now().toString(36)}`;
    try {
        await fs.writeFile(tmpPath, payload, { encoding: "utf-8" });
        await fs.rename(tmpPath, statePath);
    }
    catch (err) {
        await fs.unlink(tmpPath).catch(() => { });
        throw err;
    }
}
async function writeFileIfMissing(filePath, content) {
    try {
        await fs.writeFile(filePath, content, {
            encoding: "utf-8",
            flag: "wx",
        });
        return true;
    }
    catch (err) {
        const anyErr = err;
        if (anyErr.code !== "EEXIST") {
            throw err;
        }
        return false;
    }
}
async function fileExists(filePath) {
    try {
        await fs.access(filePath);
        return true;
    }
    catch {
        return false;
    }
}
async function hasGitRepo(dir) {
    try {
        await fs.stat(path.join(dir, ".git"));
        return true;
    }
    catch {
        return false;
    }
}
async function isGitAvailable() {
    try {
        const { execSync } = await import("node:child_process");
        execSync("git --version", { stdio: "ignore" });
        return true;
    }
    catch {
        return false;
    }
}
async function ensureGitRepo(dir, isBrandNewWorkspace) {
    if (!isBrandNewWorkspace)
        return;
    if (await hasGitRepo(dir))
        return;
    if (!(await isGitAvailable()))
        return;
    try {
        const { execSync } = await import("node:child_process");
        execSync("git init", { cwd: dir, stdio: "ignore" });
    }
    catch {
        // Ignore git init failures; workspace creation should still succeed.
    }
}
/**
 * Ensure agent workspace exists and bootstrap files are present (Open Claw one-to-one behavior).
 * Writes AGENTS.md, SOUL.md, TOOLS.md, IDENTITY.md, USER.md, HEARTBEAT.md, and BOOTSTRAP.md
 * only when missing; updates .phasezero/workspace-state.json; runs git init for brand-new dirs.
 */
export async function ensureAgentWorkspace(params) {
    const rawDir = params?.dir?.trim() ? params.dir.trim() : process.cwd();
    const dir = path.resolve(rawDir);
    await fs.mkdir(dir, { recursive: true });
    if (params?.ensureBootstrapFiles === false) {
        return { dir };
    }
    const agentsPath = path.join(dir, DEFAULT_AGENTS_FILENAME);
    const soulPath = path.join(dir, DEFAULT_SOUL_FILENAME);
    const toolsPath = path.join(dir, DEFAULT_TOOLS_FILENAME);
    const identityPath = path.join(dir, DEFAULT_IDENTITY_FILENAME);
    const userPath = path.join(dir, DEFAULT_USER_FILENAME);
    const heartbeatPath = path.join(dir, DEFAULT_HEARTBEAT_FILENAME);
    const bootstrapPath = path.join(dir, DEFAULT_BOOTSTRAP_FILENAME);
    const statePath = resolveWorkspaceStatePath(dir);
    const pathsToCheck = [agentsPath, soulPath, toolsPath, identityPath, userPath, heartbeatPath];
    const existing = await Promise.all(pathsToCheck.map((p) => fileExists(p)));
    const isBrandNewWorkspace = existing.every((v) => !v);
    const names = getWorkspaceTemplateNames();
    const pathByName = {
        [DEFAULT_AGENTS_FILENAME]: agentsPath,
        [DEFAULT_SOUL_FILENAME]: soulPath,
        [DEFAULT_TOOLS_FILENAME]: toolsPath,
        [DEFAULT_IDENTITY_FILENAME]: identityPath,
        [DEFAULT_USER_FILENAME]: userPath,
        [DEFAULT_HEARTBEAT_FILENAME]: heartbeatPath,
        [DEFAULT_BOOTSTRAP_FILENAME]: bootstrapPath,
    };
    for (const name of names) {
        if (name === DEFAULT_BOOTSTRAP_FILENAME)
            continue;
        const filePath = pathByName[name];
        if (filePath) {
            const content = getTemplate(name);
            await writeFileIfMissing(filePath, content);
        }
    }
    let state = await readWorkspaceOnboardingState(statePath);
    let stateDirty = false;
    const markState = (next) => {
        state = { ...state, ...next };
        stateDirty = true;
    };
    const nowIso = () => new Date().toISOString();
    let bootstrapExists = await fileExists(bootstrapPath);
    if (!state.bootstrapSeededAt && bootstrapExists) {
        markState({ bootstrapSeededAt: nowIso() });
    }
    if (!state.onboardingCompletedAt && state.bootstrapSeededAt && !bootstrapExists) {
        markState({ onboardingCompletedAt: nowIso() });
    }
    if (!state.bootstrapSeededAt && !state.onboardingCompletedAt && !bootstrapExists) {
        const identityTemplate = getTemplate("IDENTITY.md");
        const userTemplate = getTemplate("USER.md");
        const [identityContent, userContent] = await Promise.all([
            fs.readFile(identityPath, "utf-8").catch(() => ""),
            fs.readFile(userPath, "utf-8").catch(() => ""),
        ]);
        const legacyOnboardingCompleted = identityContent !== identityTemplate || userContent !== userTemplate;
        if (legacyOnboardingCompleted) {
            markState({ onboardingCompletedAt: nowIso() });
        }
        else {
            const bootstrapTemplate = getTemplate("BOOTSTRAP.md");
            const wroteBootstrap = await writeFileIfMissing(bootstrapPath, bootstrapTemplate);
            if (!wroteBootstrap) {
                bootstrapExists = await fileExists(bootstrapPath);
            }
            else {
                bootstrapExists = true;
            }
            if (bootstrapExists && !state.bootstrapSeededAt) {
                markState({ bootstrapSeededAt: nowIso() });
            }
        }
    }
    if (stateDirty) {
        await writeWorkspaceOnboardingState(statePath, state);
    }
    await ensureGitRepo(dir, isBrandNewWorkspace);
    return {
        dir,
        agentsPath,
        soulPath,
        toolsPath,
        identityPath,
        userPath,
        heartbeatPath,
        bootstrapPath,
    };
}
export async function isWorkspaceOnboardingCompleted(dir) {
    const statePath = resolveWorkspaceStatePath(path.resolve(dir));
    const state = await readWorkspaceOnboardingState(statePath);
    return (typeof state.onboardingCompletedAt === "string" && state.onboardingCompletedAt.trim().length > 0);
}
/** Mark workspace onboarding as complete (e.g. after bootstrap cycle). */
export async function markWorkspaceOnboardingComplete(dir) {
    const statePath = resolveWorkspaceStatePath(path.resolve(dir));
    const state = await readWorkspaceOnboardingState(statePath);
    state.onboardingCompletedAt = new Date().toISOString();
    await writeWorkspaceOnboardingState(statePath, state);
}
//# sourceMappingURL=workspace.js.map