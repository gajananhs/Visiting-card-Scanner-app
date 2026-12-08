import { formatDay } from '@/lib/dates';
import { displayName } from '@/lib/strings';
import type { ContactListItem } from '@/types/models';

export type ContactSortMode = 'name' | 'recent' | 'company';

export interface ContactSection {
  key: string;
  title: string;
  data: ContactListItem[];
}

/** First letter for the A–Z index; digits / symbols / non-Latin scripts go under "#". */
export function indexLetter(name: string): string {
  const first = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .charAt(0)
    .toUpperCase();
  return /[A-Z]/.test(first) ? first : '#';
}

/**
 * Groups an already-sorted list into sections. The repository sorts rows, so
 * this only has to cut the list at group boundaries (keeping its order).
 */
export function buildSections(items: ContactListItem[], mode: ContactSortMode): ContactSection[] {
  const sections: ContactSection[] = [];
  const byKey = new Map<string, ContactSection>();
  for (const item of items) {
    let key: string;
    let title: string;
    if (mode === 'company') {
      const company = item.company.trim();
      key = company ? company.toLowerCase() : '~none';
      title = company || 'No company';
    } else if (mode === 'recent') {
      title = formatDay(item.createdAt) || 'Earlier';
      key = title;
    } else {
      title = indexLetter(displayName(item));
      key = title;
    }
    let section = byKey.get(key);
    if (!section) {
      section = { key, title, data: [] };
      byKey.set(key, section);
      sections.push(section);
    }
    section.data.push(item);
  }
  if (mode === 'name') {
    // "#" always last, letters alphabetical (SQLite NOCASE order can interleave accents).
    sections.sort((a, b) => (a.key === '#' ? 1 : b.key === '#' ? -1 : a.key.localeCompare(b.key)));
  }
  return sections;
}
