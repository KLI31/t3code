/**
 * The vault path for a note titled `title`, numbered past the paths already taken.
 * Compared without case, since macOS and Windows vaults treat `Idea.md` and `idea.md` as one file.
 */
export function uniqueNotePath(title: string, taken: ReadonlyArray<string>): string {
  const base = title
    .trim()
    .replace(/\.md$/i, "")
    .replace(/^\/+|\/+$/g, "");
  const used = new Set(taken.map((path) => path.toLowerCase()));
  for (let copy = 1; ; copy += 1) {
    const path = `${copy === 1 ? base : `${base} ${copy}`}.md`;
    if (!used.has(path.toLowerCase())) return path;
  }
}

/** The folder a note sits in, or "" at the vault root. */
export function noteFolder(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}
