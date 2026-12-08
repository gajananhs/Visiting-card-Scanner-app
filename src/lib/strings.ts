/** Collapse internal whitespace and trim. */
export function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

export function initials(name: string, fallback = '?'): string {
  const parts = clean(name)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(' ')
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Simple, stable 32-bit string hash (FNV-1a). */
export function hashString(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Lowercase, strip accents and punctuation; used for search and duplicate matching. */
export function normalizeForMatch(value: string | null | undefined): string {
  return clean(value)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/(^|[\s\-'.(])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function displayName(c: { fullName?: string; firstName?: string; lastName?: string; company?: string }): string {
  const name = clean(c.fullName) || clean(`${c.firstName ?? ''} ${c.lastName ?? ''}`);
  return name || clean(c.company) || 'Unnamed contact';
}
