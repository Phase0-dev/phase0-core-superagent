/**
 * String Extension Utilities — Ported from Crush's internal/stringext/
 *
 * Common string operations used across the codebase.
 */

/**
 * Truncate a string with an ellipsis if it exceeds maxLength.
 */
export function truncate(str: string, maxLength: number, suffix = "..."): string {
    if (str.length <= maxLength) return str;
    return str.slice(0, maxLength - suffix.length) + suffix;
}

/**
 * Truncate output keeping both head and tail, with a count of truncated lines.
 * From Crush's bash.go:412-423 output truncation pattern.
 */
export function truncateMiddle(content: string, maxLength: number): string {
    if (content.length <= maxLength) return content;

    const halfLength = Math.floor(maxLength / 2);
    const start = content.slice(0, halfLength);
    const end = content.slice(-halfLength);
    const middle = content.slice(halfLength, -halfLength);
    const truncatedLines = middle.split("\n").length;

    return `${start}\n\n... [${truncatedLines} lines truncated] ...\n\n${end}`;
}

/**
 * Escape a string for safe shell usage.
 */
export function shellEscape(str: string): string {
    return str.replace(/"/g, '\\"').replace(/\$/g, '\\$');
}

/**
 * Count occurrences of a substring.
 */
export function countOccurrences(str: string, substr: string): number {
    if (!substr) return 0;
    return str.split(substr).length - 1;
}

/**
 * Indent every line of a string by the given amount.
 */
export function indent(str: string, spaces: number): string {
    const pad = " ".repeat(spaces);
    return str.split("\n").map(line => pad + line).join("\n");
}
