/**
 * Active working set: tracks files touched during a run.
 * Used to avoid re-sending unchanged context and to boost retrieval ranking.
 */

export interface WorkingSet {
  paths: Set<string>;
  add(path: string): void;
  has(path: string): boolean;
  toArray(): string[];
  clear(): void;
}

export function createWorkingSet(): WorkingSet {
  const paths = new Set<string>();

  return {
    paths,

    add(p: string) {
      const normalized = p.replace(/\\/g, "/").replace(/^\.\//, "");
      if (normalized) paths.add(normalized);
    },

    has(p: string) {
      const normalized = p.replace(/\\/g, "/").replace(/^\.\//, "");
      return paths.has(normalized);
    },

    toArray() {
      return Array.from(paths);
    },

    clear() {
      paths.clear();
    },
  };
}
