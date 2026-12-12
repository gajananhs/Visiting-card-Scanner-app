import type { PostalAddress } from '@/types/models';

import { ADDRESS_KEYWORDS, CITIES, COMPANY_KEYWORDS, COMPANY_SUFFIXES, COUNTRIES, INDIAN_STATES } from './dictionaries';
import { containsPhrase, escapeRe } from './normalize';
import { stateFromPin } from './pincodes';
import type { Frame } from './types';

const PIN_RE = /(?:^|[^\d])([1-9]\d{2})(?:\s?-\s?|\s)?(\d{3})(?!\d)/;
const US_ZIP_RE = /\b([A-Z]{2})\s+(\d{5}(?:-\d{4})?)\b/;
const UK_POSTCODE_RE = /\b([A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})\b/;
const HOUSE_NO_RE = /^(?:#|no\.?|plot|flat|shop|office|unit|door|d\.?\s?no\.?|h\.?\s?no\.?|s\.?\s?no\.?|survey|site)\s*[\w/-]*\d|^\d+[a-z]?\s*[,/-]/i;

interface Match {
  canonical: string;
  alias: string;
}

function findLongest(text: string, table: Record<string, string[]> | { name: string; aliases: string[] }[]): Match | null {
  const entries: [string, string[]][] = Array.isArray(table) ? table.map((s) => [s.name, s.aliases]) : Object.entries(table);
  let best: Match | null = null;
  for (const [canonical, aliases] of entries) {
    for (const alias of aliases) {
      if ((!best || alias.length > best.alias.length) && containsPhrase(text, alias)) best = { canonical, alias };
    }
  }
  return best;
}

export const findState = (text: string) => findLongest(text, INDIAN_STATES);
export const findCity = (text: string) => findLongest(text, CITIES);
export const findCountry = (text: string) => findLongest(text, COUNTRIES);

export function findPin(text: string): string | null {
  const m = PIN_RE.exec(text);
  return m ? `${m[1]}${m[2]}` : null;
}

/** Heuristic score: how much a line looks like part of a postal address. */
export function scoreAddressLine(text: string): number {
  let score = 0;
  const lower = text.toLowerCase();
  if (findPin(text) && /[a-z]/i.test(text)) score += 3;
  else if (findPin(text)) score += 1.5;
  if (/\bpin(?:\s?code)?\b|\bzip\b|\bpost(?:al)?\s?code\b/i.test(text)) score += 1;
  if (findState(text)) score += 2.5;
  if (findCity(text)) score += 1.5;
  const country = findCountry(text);
  if (country && (new RegExp(`(^|,\\s*)${escapeRe(country.alias)}\\.?$`, 'i').test(text.trim()) || score >= 1.5)) score += 1.2;
  if (US_ZIP_RE.test(text)) score += 2.5;
  else if (UK_POSTCODE_RE.test(text) && /\d/.test(text)) score += 1.5;

  let keywordHits = 0;
  for (const k of ADDRESS_KEYWORDS) {
    if (containsPhrase(lower, k)) keywordHits++;
    if (keywordHits >= 4) break;
  }
  if (keywordHits) score += 1.2 + 0.6 * (keywordHits - 1);
  if (HOUSE_NO_RE.test(text.trim())) score += 1;
  if ((text.match(/,/g) ?? []).length >= 2) score += 0.5;
  if (COMPANY_SUFFIXES.some((s) => containsPhrase(lower, s))) score -= 2;
  const companyWords = COMPANY_KEYWORDS.filter(
    (k) => !['india', 'park', 'estate', 'estates', 'society', 'works', 'market', 'mills'].includes(k) && containsPhrase(lower, k),
  ).length;
  if (companyWords && !findPin(text)) score -= 1.5;
  return score;
}

export interface AddressCandidate {
  index: number;
  text: string;
  blockIndex: number;
  /** Position on the card, when the OCR engine reports it. */
  frame?: Frame;
}

/** Longest address the parser will assemble (lines). */
const MAX_ADDRESS_LINES = 8;

type Scored = AddressCandidate & { score: number };

/**
 * The candidate that directly continues `from` in the given direction:
 * the next line of the same OCR block, otherwise the nearest line in the
 * same column just above / below it. Lines made only of phone numbers,
 * e-mails or websites are not candidates, so they never break an address.
 */
function neighbour(
  from: Scored,
  all: Scored[],
  dir: 1 | -1,
  taken: Set<Scored>,
  contactFrames: Frame[],
): { line: Scored; sameBlock: boolean } | null {
  const free = all.filter((c) => !taken.has(c));
  const inBlock = free
    .filter((c) => c.blockIndex === from.blockIndex && (c.index - from.index) * dir > 0)
    .sort((a, b) => (a.index - b.index) * dir)[0];
  if (inBlock) return { line: inBlock, sameBlock: true };

  const f = from.frame;
  if (!f) {
    // No geometry: the next candidate in reading order.
    const next = free.filter((c) => (c.index - from.index) * dir > 0).sort((a, b) => (a.index - b.index) * dir)[0];
    return next ? { line: next, sameBlock: false } : null;
  }
  let best: Scored | null = null;
  let bestGap = Infinity;
  for (const c of free) {
    const g = c.frame;
    if (!g) continue;
    const h = Math.max(f.height, g.height);
    const overlaps = Math.min(f.left + f.width, g.left + g.width) - Math.max(f.left, g.left) > 0;
    if (!overlaps && Math.abs(f.left - g.left) > 1.5 * h) continue; // another column
    let gap = dir === 1 ? g.top - (f.top + f.height) : f.top - (g.top + g.height);
    // Lines holding only a phone, e-mail or website between the two do not count as a gap.
    const [top, bottom] = dir === 1 ? [f.top + f.height, g.top] : [g.top + g.height, f.top];
    for (const k of contactFrames) {
      const inColumn = Math.min(f.left + f.width, k.left + k.width) - Math.max(f.left, k.left) > 0 || Math.abs(f.left - k.left) <= 1.5 * h;
      if (inColumn && k.top >= top - 0.5 * h && k.top + k.height <= bottom + 0.5 * h) gap -= k.height * 1.5;
    }
    if (gap < -0.5 * h || gap > 2.5 * h) continue;
    if (gap < bestGap) {
      best = c;
      bestGap = gap;
    }
  }
  return best ? { line: best, sameBlock: false } : null;
}

/** A short line with no negative signals, e.g. a bare locality such as "Yeshwanthpur". */
const isNeutral = (c: Scored) => c.score >= 0 && c.text.length <= 40 && !/\d{7,}/.test(c.text);

/**
 * Picks the most address-like group of lines and splits it into components.
 * The group grows from the strongest line through the rest of its OCR block
 * and through the lines directly above / below it in the same column, so an
 * address keeps all its lines even when another column, a phone number or an
 * e-mail sits between them. Returns null when nothing looks like an address.
 */
export function extractAddress(
  lines: AddressCandidate[],
  hints: { indianContext: boolean },
  /** Positions of lines that held only contact details (phone, e-mail, website). */
  contactFrames: Frame[] = [],
): (PostalAddress & { confidence: number; lines: number[] }) | null {
  if (!lines.length) return null;
  const scored: Scored[] = lines.map((l) => ({ ...l, score: scoreAddressLine(l.text) }));
  const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
  if (best.score < 2) return null;

  const run: Scored[] = [best];
  const taken = new Set<Scored>(run);
  // A second postal code means a second address (e.g. head office and works): stop there.
  const hasPin = (c: Scored) => Boolean(findPin(c.text));
  const accepts = (c: Scored, sameBlock: boolean) =>
    c.score >= (sameBlock ? 0.5 : 1.2) && !(hasPin(c) && run.some(hasPin));

  for (const dir of [-1, 1] as const) {
    while (run.length < MAX_ADDRESS_LINES) {
      const edge = dir === -1 ? run[0] : run[run.length - 1];
      const n = neighbour(edge, scored, dir, taken, contactFrames);
      if (!n) break;
      let add: Scored[] = [];
      if (accepts(n.line, n.sameBlock)) {
        add = [n.line];
      } else if (isNeutral(n.line)) {
        // Bridge a plain locality line when real address text continues past it.
        const after = neighbour(n.line, scored, dir, new Set([...taken, n.line]), contactFrames);
        if (after && after.line.score >= 1.2 && run.length + 2 <= MAX_ADDRESS_LINES) add = [n.line, after.line];
      }
      if (!add.length) break;
      for (const a of add) {
        taken.add(a);
        if (dir === -1) run.unshift(a);
        else run.push(a);
      }
    }
  }

  const total = run.reduce((s, l) => s + Math.max(0, l.score), 0);
  if (total < 2.5) return null;

  const joined = run
    .map((l) => l.text.replace(/^(?:addr(?:ess)?|add|regd\.?\s*off(?:ice)?|corp\.?\s*off(?:ice)?|works|factory|branch)\s*[:.-]\s*/i, ''))
    .join(', ');
  const parts = parseAddressText(joined, hints);
  const strong = Boolean(parts.postalCode && (parts.state || parts.city));
  return {
    ...parts,
    confidence: strong ? 0.9 : parts.postalCode ? 0.75 : total >= 4 ? 0.65 : 0.5,
    lines: run.map((l) => l.index),
  };
}

/** Splits a free-text address into street / city / state / postal code / country. */
export function parseAddressText(text: string, hints: { indianContext: boolean }): PostalAddress {
  let street = text;
  let postalCode = '';
  let state = '';
  let city = '';
  let country = '';

  const remove = (fragment: string) => {
    street = street.replace(new RegExp(escapeRe(fragment), 'i'), ' ');
  };

  const pinMatch = PIN_RE.exec(text);
  const us = US_ZIP_RE.exec(text);
  const uk = UK_POSTCODE_RE.exec(text);

  if (pinMatch) {
    postalCode = `${pinMatch[1]}${pinMatch[2]}`;
    street = street.replace(new RegExp(`(?:pin(?:\\s?code)?\\s*[:.-]?\\s*)?${pinMatch[1]}(?:\\s?-\\s?|\\s)?${pinMatch[2]}`, 'i'), ' ');
  } else if (us) {
    postalCode = us[2];
    state = us[1];
    country = 'United States';
    remove(us[0]);
  } else if (uk && /\d/.test(uk[1])) {
    postalCode = uk[1].toUpperCase();
    country = 'United Kingdom';
    remove(uk[1]);
  }

  const st = findState(street);
  if (st && !state) {
    state = st.canonical;
    // Keep "Delhi" as the city when the state alias is the city itself.
    if (st.canonical !== 'Delhi' && st.canonical !== 'Chandigarh' && st.canonical !== 'Puducherry') {
      street = street.replace(new RegExp(`(?:^|[\\s,(-])${escapeRe(st.alias)}(?=$|[\\s,).-])`, 'i'), ' ');
    }
  }

  const ct = findCity(street);
  if (ct) {
    city = ct.canonical;
    street = street.replace(new RegExp(`(?:^|[\\s,(-])${escapeRe(ct.alias)}(?=$|[\\s,).-])`, 'i'), ' ');
  } else if (postalCode && pinMatch) {
    // Unknown town: the chunk right before the PIN, e.g. "Peenya, Tumkur - 572101".
    const before = text.slice(0, pinMatch.index + pinMatch[0].indexOf(pinMatch[1]));
    const chunks = before.split(/,/).map((c) => c.replace(/[-–:]|pin(?:\s?code)?/gi, ' ').trim()).filter(Boolean);
    const candidate = chunks[chunks.length - 1];
    if (candidate && /^[A-Za-z][A-Za-z .]{2,28}$/.test(candidate) && candidate.split(' ').length <= 3) {
      city = candidate.replace(/\s+/g, ' ');
      remove(candidate);
    }
  }

  const co = findCountry(street);
  if (co) {
    country = co.canonical;
    street = street.replace(new RegExp(`(?:^|[\\s,(-])${escapeRe(co.alias)}(?=$|[\\s,).-])`, 'i'), ' ');
  }
  if (!country && (state && INDIAN_STATES.some((s) => s.name === state) || (pinMatch && hints.indianContext))) {
    country = 'India';
  }
  if (!state && city === 'Delhi') state = 'Delhi';
  // Infer the state from the PIN code when the card omits it.
  if (!state && pinMatch && (country === 'India' || hints.indianContext)) state = stateFromPin(postalCode) ?? '';

  street = tidyStreet(street);

  return { street, city, state, postalCode, country };
}

/** Cleans separators and brackets left behind after removing address components. */
export function tidyStreet(input: string): string {
  let s = input.replace(/\(\s*\)/g, ' ');
  const opens = (s.match(/\(/g) ?? []).length;
  const closes = (s.match(/\)/g) ?? []).length;
  if (opens !== closes) s = s.replace(/[()]/g, ' ');
  s = s.replace(/\s+/g, ' ');
  s = s.replace(/\s*[-–:]\s*(?=,|$)/g, '');
  s = s.replace(/(^|,)\s*[-–:]\s*/g, '$1 ');
  s = s.replace(/\s*,[\s,]*/g, ', ');
  s = s.replace(/^[\s,.\-–:;]+|[\s,\-–:;.]+$/g, '');
  return s.trim();
}
