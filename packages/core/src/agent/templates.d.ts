/**
 * Agent workspace templates: AGENTS.md, SOUL.md, TOOLS.md, IDENTITY.md, USER.md, HEARTBEAT.md, BOOTSTRAP.md.
 * Content extracted from Open Claw reference; stripped of frontmatter when served (same as Open Claw).
 */
/** Strip YAML frontmatter (between --- and ---) from template content, same as Open Claw. */
export declare function stripFrontMatter(content: string): string;
declare const BOOTSTRAP_FILE_NAMES: readonly ["AGENTS.md", "SOUL.md", "TOOLS.md", "IDENTITY.md", "USER.md", "HEARTBEAT.md", "BOOTSTRAP.md"];
export type WorkspaceTemplateName = (typeof BOOTSTRAP_FILE_NAMES)[number];
export declare function getTemplate(name: WorkspaceTemplateName): string;
export declare function getWorkspaceTemplateNames(): readonly WorkspaceTemplateName[];
export {};
