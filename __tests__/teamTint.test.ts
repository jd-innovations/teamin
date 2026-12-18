import { teamTintIndex, teamTintOf } from '@/lib/teamTint';

describe('teamTintIndex', () => {
  it('is stable for the same id', () => {
    const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    expect(teamTintIndex(id, 8)).toBe(teamTintIndex(id, 8));
  });

  it('stays inside the palette', () => {
    for (let i = 0; i < 200; i++) {
      const index = teamTintIndex(`team-${i}`, 8);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(8);
    }
  });

  it('spreads ids across every color', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) seen.add(teamTintIndex(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, 8));
    expect(seen.size).toBe(8);
  });

  it('handles an empty palette', () => {
    expect(teamTintIndex('x', 0)).toBe(0);
    expect(teamTintOf('x', [])).toBeUndefined();
  });
});
