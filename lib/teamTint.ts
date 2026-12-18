/**
 * Which team color (`color.teamTint`) a team gets while it has no cover photo. Derived from the team's id, so it looks
 * random across teams but stays the same on every screen, device and reload, with nothing stored.
 */
export function teamTintIndex(key: string, count: number): number {
  if (count <= 0) return 0;
  // FNV-1a: cheap and spreads similar ids (UUIDs differing in a few characters) across the palette.
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % count;
}

/** The team's color from the palette. */
export function teamTintOf(key: string, palette: readonly string[]): string | undefined {
  return palette[teamTintIndex(key, palette.length)];
}
