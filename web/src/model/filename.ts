/**
 * A project or part name as a file name. Letters of every language stay — a Thai name used to
 * lose all of them, so every Thai project's PDF was called "layout.pdf" (or "1.pdf") — and
 * everything a file system may refuse becomes "_". The one rule for every download.
 */
export function fileStem(name: string, fallback = "layout"): string {
  return name.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "_").replace(/^[_.]+|[_.]+$/g, "").slice(0, 120) || fallback;
}
