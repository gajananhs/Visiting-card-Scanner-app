import { encodeQr, matrixToPath, type QrMatrix } from '../qr';

function fake(rows: string[]): QrMatrix {
  return { size: rows.length, isDark: (r, c) => rows[r][c] === '#' };
}

describe('matrixToPath', () => {
  it('merges horizontal runs into one sub-path each', () => {
    const p = matrixToPath(fake(['##.', '.#.', '###']), { quiet: 0 });
    expect(p.d).toBe('M0 0h2v1h-2zM1 1h1v1h-1zM0 2h3v1h-3z');
    expect(p.viewBox).toBe(3);
    expect(p.badge).toBeNull();
  });

  it('offsets by the quiet zone', () => {
    const p = matrixToPath(fake(['#']), { quiet: 2 });
    expect(p.d).toBe('M2 2h1v1h-1z');
    expect(p.viewBox).toBe(5);
  });

  it('clears a centred odd square for a badge', () => {
    const rows = Array.from({ length: 7 }, () => '#######');
    const p = matrixToPath(fake(rows), { quiet: 0, clearCenter: 2 });
    // 2 is rounded up to 3 → modules 2..4 cleared on rows 2..4
    expect(p.badge).toEqual({ x: 2, size: 3 });
    expect(p.d).toContain('M0 3h2v1h-2zM5 3h2v1h-2z');
    expect(p.d).toContain('M0 0h7v1h-7z');
  });
});

describe('encodeQr', () => {
  it('produces a square matrix with finder patterns', () => {
    const m = encodeQr('https://cards.example.com/c/AbCdEfGhIjKlMn', 'H');
    expect(m.size).toBeGreaterThanOrEqual(21);
    expect((m.size - 17) % 4).toBe(0);
    // Top-left finder: outer ring dark, separator light
    expect(m.isDark(0, 0)).toBe(true);
    expect(m.isDark(0, 6)).toBe(true);
    expect(m.isDark(7, 7)).toBe(false);
  });
});
