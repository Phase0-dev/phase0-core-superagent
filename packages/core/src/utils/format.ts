/**
 * Output Format Utilities — Ported from Crush's internal/format/
 *
 * Structured output formatting for tool responses and UI display.
 */

/**
 * Wrap content in XML tags for LLM clarity.
 * Used extensively by Crush's system prompt templates.
 */
export function xmlWrap(tag: string, content: string, attrs?: Record<string, string>): string {
    const attrStr = attrs
        ? " " + Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")
        : "";
    return `<${tag}${attrStr}>\n${content}\n</${tag}>`;
}

/**
 * Format a list of items as a numbered or bulleted list.
 */
export function formatList(items: string[], style: "numbered" | "bullet" = "bullet"): string {
    if (items.length === 0) return "(none)";
    return items.map((item, i) =>
        style === "numbered" ? `${i + 1}. ${item}` : `- ${item}`
    ).join("\n");
}

/**
 * Format bytes into human-readable size.
 */
export function formatBytes(bytes: number): string {
    if (bytes === 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const size = bytes / Math.pow(1024, i);
    return `${size.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/**
 * Format duration in milliseconds to human-readable string.
 */
export function formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
    const minutes = Math.floor(ms / 60_000);
    const seconds = ((ms % 60_000) / 1000).toFixed(0);
    return `${minutes}m ${seconds}s`;
}
