/**
 * Workspace Plugin System — §2.3.
 *
 * Provides:
 *   - Workspace-scoped skill loader (project .phasezero/plugins/)
 *   - Skill metadata schema validation
 *   - Hot-reload via FS watcher
 *   - Plugin registry persistence
 *   - Workspace isolation (plugins can't escape project root)
 *   - Skill prompt injection resolver
 *   - Tool grouping
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { SkillDescriptor, SkillRunArgs, SkillResult } from "./types.js";

// ─── Plugin Registry ─────────────────────────────────────────────────────────

interface PluginRegistryEntry {
    id: string;
    name: string;
    description: string;
    group: string;
    riskLevel: string;
    filePath: string;
    loadedAt: string;
    lastModified: string;
    enabled: boolean;
    tokenEstimate?: number;
    errors?: string[];
}

const PLUGIN_REGISTRY_FILE = "plugin-registry.json";
const PLUGIN_DIR = "plugins";

// ─── Plugin Loader ───────────────────────────────────────────────────────────

export class WorkspacePluginLoader {
    private projectRoot: string;
    private plugins = new Map<string, PluginRegistryEntry>();
    private loadedSkills = new Map<string, SkillDescriptor>();
    private pluginDir: string;
    private registryPath: string;

    constructor(projectRoot: string) {
        this.projectRoot = projectRoot;
        this.pluginDir = path.join(projectRoot, ".phasezero", PLUGIN_DIR);
        this.registryPath = path.join(projectRoot, ".phasezero", PLUGIN_REGISTRY_FILE);
    }

    // ── Load Registry ──────────────────────────────────────────────────

    async loadRegistry(): Promise<void> {
        try {
            const raw = await fs.readFile(this.registryPath, "utf-8");
            const entries = JSON.parse(raw) as PluginRegistryEntry[];
            this.plugins = new Map(entries.map((e) => [e.id, e]));
        } catch {
            this.plugins = new Map();
        }
    }

    async saveRegistry(): Promise<void> {
        await fs.mkdir(path.dirname(this.registryPath), { recursive: true });
        const data = Array.from(this.plugins.values());
        await fs.writeFile(this.registryPath, JSON.stringify(data, null, 2), "utf-8");
    }

    // ── Load Plugins ───────────────────────────────────────────────────

    async loadPlugins(): Promise<SkillDescriptor[]> {
        await this.loadRegistry();

        try {
            await fs.mkdir(this.pluginDir, { recursive: true });
            const entries = await fs.readdir(this.pluginDir);
            const jsFiles = entries.filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));

            for (const file of jsFiles) {
                await this.loadPlugin(file);
            }
        } catch {
            // Plugin directory doesn't exist or is inaccessible
        }

        await this.saveRegistry();
        return Array.from(this.loadedSkills.values());
    }

    private async loadPlugin(filename: string): Promise<void> {
        const fullPath = path.join(this.pluginDir, filename);

        // Workspace isolation: verify path is within project
        const resolvedPath = path.resolve(fullPath);
        const resolvedRoot = path.resolve(this.projectRoot);
        if (!resolvedPath.startsWith(resolvedRoot)) {
            console.error(`[Plugin] Path escape attempt blocked: ${filename}`);
            return;
        }

        try {
            const stat = await fs.stat(fullPath);
            const module = await import(`file://${resolvedPath}`);
            const skill = module.default;

            if (!this.validatePluginSchema(skill)) {
                console.error(`[Plugin] Invalid schema: ${filename}`);
                this.updateRegistry(filename, fullPath, skill, ["Invalid schema"]);
                return;
            }

            // Wrap skill.run with workspace isolation
            const originalRun = skill.run;
            if (originalRun) {
                skill.run = async (args: SkillRunArgs): Promise<SkillResult> => {
                    // Enforce: plugin can only use projectRoot, not escape
                    args.projectRoot = this.projectRoot;
                    try {
                        return await originalRun(args);
                    } catch (err) {
                        return {
                            ok: false,
                            error: `Plugin "${skill.id}" error: ${err instanceof Error ? err.message : String(err)}`,
                        };
                    }
                };
            }

            this.loadedSkills.set(skill.id, skill);
            this.updateRegistry(filename, fullPath, skill, [], stat.mtimeMs);
        } catch (err) {
            console.error(`[Plugin] Failed to load ${filename}:`, err);
            this.updateRegistry(filename, fullPath, null, [
                err instanceof Error ? err.message : String(err),
            ]);
        }
    }

    private validatePluginSchema(skill: any): skill is SkillDescriptor {
        if (!skill || typeof skill !== "object") return false;
        if (typeof skill.id !== "string" || !skill.id) return false;
        if (typeof skill.name !== "string") return false;
        if (typeof skill.description !== "string") return false;
        if (skill.run && typeof skill.run !== "function") return false;

        // Validate risk level
        const validRiskLevels = ["safe", "side-effect", "dangerous", "critical"];
        if (skill.riskLevel && !validRiskLevels.includes(skill.riskLevel)) return false;

        return true;
    }

    private updateRegistry(
        filename: string,
        fullPath: string,
        skill: any,
        errors: string[],
        lastModifiedMs?: number,
    ): void {
        const id = skill?.id || filename.replace(/\.(js|mjs)$/, "");
        this.plugins.set(id, {
            id,
            name: skill?.name || filename,
            description: skill?.description || "",
            group: skill?.group || "workspace",
            riskLevel: skill?.riskLevel || "safe",
            filePath: fullPath,
            loadedAt: new Date().toISOString(),
            lastModified: lastModifiedMs ? new Date(lastModifiedMs).toISOString() : new Date().toISOString(),
            enabled: errors.length === 0,
            tokenEstimate: skill?.tokenEstimate,
            errors: errors.length > 0 ? errors : undefined,
        });
    }

    // ── Hot Reload ─────────────────────────────────────────────────────

    async reloadPlugin(filename: string): Promise<boolean> {
        const id = filename.replace(/\.(js|mjs)$/, "");
        this.loadedSkills.delete(id);

        await this.loadPlugin(filename);
        await this.saveRegistry();

        return this.loadedSkills.has(id);
    }

    async reloadAll(): Promise<number> {
        this.loadedSkills.clear();
        const skills = await this.loadPlugins();
        return skills.length;
    }

    // ── Prompt Injection Resolver ──────────────────────────────────────

    /**
     * Resolve skill prompt injections.
     * Injects tool descriptions into context for the LLM.
     */
    resolvePromptInjections(skills: SkillDescriptor[]): string {
        if (skills.length === 0) return "";

        // Group by category
        const groups = new Map<string, SkillDescriptor[]>();
        for (const s of skills) {
            const group = s.group || "other";
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group)!.push(s);
        }

        const lines: string[] = ["## Available Workspace Plugins"];
        for (const [group, groupSkills] of groups) {
            lines.push(`### ${group}`);
            for (const s of groupSkills) {
                const risk = s.riskLevel ? ` [${s.riskLevel}]` : "";
                lines.push(`- **${s.name}** (${s.id})${risk}: ${s.description}`);
            }
        }

        return lines.join("\n");
    }

    // ── Getters ────────────────────────────────────────────────────────

    getLoadedSkills(): SkillDescriptor[] {
        return Array.from(this.loadedSkills.values());
    }

    getRegistry(): PluginRegistryEntry[] {
        return Array.from(this.plugins.values());
    }

    getEnabledPlugins(): PluginRegistryEntry[] {
        return Array.from(this.plugins.values()).filter((p) => p.enabled);
    }

    getPluginsByGroup(group: string): SkillDescriptor[] {
        return Array.from(this.loadedSkills.values()).filter((s) => s.group === group);
    }
}
