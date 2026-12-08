import { titleCase } from '@/lib/strings';

import {
  COMPANY_KEYWORDS,
  COMPANY_SUFFIXES,
  DEGREES,
  DEPARTMENTS,
  DESIGNATION_KEYWORDS,
  HONORIFICS,
  NOT_NAME_WORDS,
  STRONG_DESIGNATION,
} from './dictionaries';
import { containsPhrase } from './normalize';
import type { Line, Scored } from './types';

export interface EntityHints {
  /** Local parts of e-mail addresses, e.g. "rajesh.kumar". */
  emailLocals: string[];
  /** Registrable labels of non-free e-mail domains and websites, e.g. "acmetech". */
  domainLabels: string[];
}

export interface EntityResult {
  prefix: string;
  fullName: Scored<string> | null;
  firstName: string;
  lastName: string;
  jobTitle: Scored<string> | null;
  department: Scored<string> | null;
  company: Scored<string> | null;
  qualifications: Scored<string> | null;
  used: Set<number>;
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

function wordsOf(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** True when the line is mostly a list of degrees, e.g. "MBBS, MD (Paediatrics)". */
export function isQualificationLine(text: string): boolean {
  const tokens = text
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\s,/]+/)
    .map((t) => t.toLowerCase().replace(/[^a-z.]/g, ''))
    .filter(Boolean);
  if (!tokens.length) return false;
  const hits = tokens.filter((t) => DEGREES.includes(t) || DEGREES.includes(t.replace(/\.$/, ''))).length;
  return hits >= 2 || (hits === 1 && tokens.length === 1 && /[.]/.test(text)) || hits / tokens.length >= 0.6;
}

export function designationScore(text: string): number {
  if (isQualificationLine(text)) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  let strong = false;
  for (const k of DESIGNATION_KEYWORDS) {
    if (containsPhrase(lower, k)) {
      score += STRONG_DESIGNATION.has(k) ? 1 : 0.35;
      if (STRONG_DESIGNATION.has(k)) strong = true;
    }
  }
  if (/\b(?:of|&|and)\b/.test(lower) && strong) score += 0.2;
  if (/\d/.test(text)) score -= 0.8;
  if (wordsOf(text).length > 8) score -= 0.8;
  return strong ? score : Math.min(score, 0.6);
}

export function companyScore(text: string, hints: EntityHints): number {
  const lower = text.toLowerCase();
  let score = 0;
  if (COMPANY_SUFFIXES.some((s) => containsPhrase(lower, s))) score += 2;
  const kw = COMPANY_KEYWORDS.filter((k) => containsPhrase(lower, k)).length;
  score += Math.min(kw, 2) * 0.8;
  const compact = letters(text);
  for (const label of hints.domainLabels) {
    if (label.length < 3 || compact.length < 3) continue;
    if (compact === label || compact.startsWith(label) || label.startsWith(compact)) score += 2;
    else if (compact.includes(label) || label.includes(compact.slice(0, Math.max(4, Math.floor(compact.length * 0.6))))) score += 1.2;
    else if (acronymOf(text) === label) score += 1.5;
  }
  if (/&/.test(text) && !/\b(?:sales|marketing)\b/i.test(text)) score += 0.3;
  if (/\d{3,}/.test(text)) score -= 1;
  return score;
}

function acronymOf(text: string): string {
  return wordsOf(text)
    .filter((w) => /^[A-Za-z]/.test(w) && !/^(?:pvt|ltd|private|limited|llp|inc|the|of|and|&)$/i.test(w.replace(/\./g, '')))
    .map((w) => w[0].toLowerCase())
    .join('');
}

export function departmentOf(text: string): string | null {
  const lower = text.toLowerCase().trim();
  const m = /^(?:dept\.?|department)\s+(?:of\s+)?(.+)$/i.exec(text.trim()) ?? /^(.+?)\s+(?:dept\.?|department|division|team)$/i.exec(text.trim());
  if (m) return m[1].trim();
  const bare = lower.replace(/[^a-z& ]/g, '').trim();
  if (DEPARTMENTS.includes(bare)) return text.trim();
  if (bare.split(/\s*(?:&|and)\s*/).every((part) => DEPARTMENTS.includes(part.trim())) && bare.includes(' ')) return text.trim();
  return null;
}

const PREFIX_DISPLAY: Record<string, string> = {
  mr: 'Mr.', mrs: 'Mrs.', ms: 'Ms.', miss: 'Miss', dr: 'Dr.', prof: 'Prof.', er: 'Er.', ca: 'CA', cs: 'CS',
  adv: 'Adv.', shri: 'Shri', sri: 'Sri', smt: 'Smt.', kum: 'Kum.', capt: 'Capt.', col: 'Col.', maj: 'Maj.',
  lt: 'Lt.', gen: 'Gen.', brig: 'Brig.', sir: 'Sir', dame: 'Dame', rev: 'Rev.', fr: 'Fr.', hon: 'Hon.',
};
const HONORIFIC_RE = new RegExp(`^(${HONORIFICS.join('|')})\\.?\\s+(?=\\p{L})`, 'iu');

export function stripHonorific(text: string): { prefix: string; rest: string } {
  const m = HONORIFIC_RE.exec(text);
  if (!m) return { prefix: '', rest: text };
  const key = m[1].toLowerCase();
  // Professional prefixes CA / CS only count when written in capitals.
  if ((key === 'ca' || key === 'cs') && m[1] !== m[1].toUpperCase()) return { prefix: '', rest: text };
  return { prefix: PREFIX_DISPLAY[key] ?? m[1], rest: text.slice(m[0].length) };
}

/** How strongly the line's words appear in an e-mail local part. */
function emailNameAffinity(text: string, locals: string[]): number {
  const tokens = wordsOf(text.toLowerCase())
    .map((w) => w.replace(/[^a-z]/g, ''))
    .filter((w) => w.length >= 2);
  if (!tokens.length) return 0;
  let best = 0;
  for (const local of locals) {
    const l = local.toLowerCase().replace(/[^a-z]/g, '');
    if (!l) continue;
    let hits = 0;
    for (const t of tokens) if (t.length >= 3 ? l.includes(t) : l.startsWith(t)) hits++;
    const initials = tokens.map((t) => t[0]).join('');
    const surname = tokens[tokens.length - 1];
    if (hits === 0 && surname.length >= 3 && l.includes(surname) && l.startsWith(initials[0])) hits = 1;
    best = Math.max(best, hits / tokens.length);
  }
  return best;
}

export function nameScore(line: Line, hints: EntityHints): number {
  if (line.script !== 'latin') return -5;
  const { rest } = stripHonorific(line.text);
  const words = wordsOf(rest);
  if (words.length === 0 || words.length > 5) return -5;
  if (/[0-9@/:#+=_]/.test(rest)) return -5;
  if (words.some((w) => NOT_NAME_WORDS.has(w.toLowerCase().replace(/[^a-z-]/g, '')))) return -3;

  let score = 0;
  const alphaWords = words.filter((w) => /^[\p{L}][\p{L}'.-]*$/u.test(w));
  if (alphaWords.length !== words.length) score -= 1.5;
  if (words.length >= 2 && words.length <= 4) score += 1.2;
  else if (words.length === 1) score -= 0.4;
  const capitalised = words.every((w) => /^\p{Lu}/u.test(w));
  if (capitalised) score += 0.6;
  // Initials like "R. K." are very typical for Indian names.
  if (words.some((w) => /^\p{Lu}\.?$/u.test(w))) score += 0.3;
  score += Math.min(1.2, Math.max(0, line.relSize - 1) * 2);
  if (line.relTop < 0.45) score += 0.3;
  score += emailNameAffinity(rest, hints.emailLocals) * 2.5;
  if (stripHonorific(line.text).prefix) score += 0.8;
  score -= designationScore(rest) * 1.5;
  score -= companyScore(rest, hints) * 1.2;
  if (departmentOf(rest)) score -= 2;
  return score;
}

function prettyName(text: string): string {
  const isAllCaps = text === text.toUpperCase() && /[A-Z]{2}/.test(text);
  const isAllLower = text === text.toLowerCase();
  return (isAllCaps || isAllLower ? titleCase(text) : text).replace(/\s+/g, ' ').trim();
}

export function splitName(fullName: string): { firstName: string; lastName: string } {
  const words = wordsOf(fullName);
  if (words.length <= 1) return { firstName: words[0] ?? '', lastName: '' };
  // Trailing initials ("Ramesh K.") stay with the last name.
  const lastName = words[words.length - 1];
  return { firstName: words.slice(0, -1).join(' '), lastName };
}

/** Splits "Manager - Sales" into title + department when the tail is a department. */
function splitTitle(text: string): { title: string; department: string | null } {
  const m = /^(.+?)\s*(?:[-–,|(]|\bin\b)\s*([^-–,|()]+?)\)?$/.exec(text);
  if (m) {
    const dept = departmentOf(m[2]);
    if (dept && designationScore(m[1]) >= 1) return { title: m[1].trim(), department: dept };
  }
  return { title: text.trim(), department: null };
}

/**
 * Assigns name, designation, company and department from the lines left over
 * after contact points and the address were extracted.
 */
export function extractEntities(lines: Line[], hints: EntityHints): EntityResult {
  const used = new Set<number>();
  const result: EntityResult = {
    prefix: '',
    fullName: null,
    firstName: '',
    lastName: '',
    jobTitle: null,
    department: null,
    company: null,
    qualifications: null,
    used,
  };
  const pool = lines.filter((l) => l.text.length >= 2 && /\p{L}{2}/u.test(l.text));

  // 0. Degrees ("MBBS, MD") are kept as a custom field, never as a title.
  const quals = pool.find((l) => isQualificationLine(l.text));
  if (quals) {
    used.add(quals.index);
    result.qualifications = { value: quals.text, confidence: 0.8, lines: [quals.index] };
  }

  // 1. Designation: strongest title-like line.
  const titles = pool
    .filter((l) => !used.has(l.index))
    .map((l) => ({ l, s: designationScore(l.text) }))
    .filter((x) => x.s >= 1)
    .sort((a, b) => b.s - a.s);

  // 2. Company: suffixes, keywords, e-mail / website domain affinity, prominence.
  const companies = pool
    .map((l) => ({
      l,
      s:
        companyScore(l.text, hints) +
        (l.relSize > 1.25 ? 0.5 : 0) +
        (l.relTop < 0.25 ? 0.2 : 0) -
        designationScore(l.text) * 0.8 -
        (isQualificationLine(l.text) ? 3 : 0),
    }))
    .filter((x) => x.s >= 1.2)
    .sort((a, b) => b.s - a.s);

  // 3. Name candidates.
  const names = pool
    .filter((l) => !used.has(l.index))
    .map((l) => {
      let s = nameScore(l, hints);
      // A name usually sits directly above the designation.
      const t = titles[0]?.l;
      if (t && (t.index === l.index + 1 || (t.blockIndex === l.blockIndex && t.index === l.index + 2))) s += 0.8;
      return { l, s };
    })
    .filter((x) => x.s >= 1)
    .sort((a, b) => b.s - a.s);

  const namePick = names[0];
  if (namePick) {
    const { prefix, rest } = stripHonorific(namePick.l.text);
    const full = prettyName(rest);
    used.add(namePick.l.index);
    result.prefix = prefix;
    const affinity = emailNameAffinity(rest, hints.emailLocals);
    const margin = namePick.s - (names[1]?.s ?? 0);
    result.fullName = {
      value: full,
      confidence: Math.min(0.97, 0.45 + affinity * 0.35 + Math.min(margin, 2) * 0.12 + (namePick.l.relSize > 1.15 ? 0.08 : 0)),
      lines: [namePick.l.index],
    };
    Object.assign(result, splitName(full));
  }

  const titlePick = titles.find((t) => !used.has(t.l.index));
  if (titlePick) {
    used.add(titlePick.l.index);
    const { title, department } = splitTitle(titlePick.l.text);
    let value = title;
    // Two-line designations: "Senior Vice President" / "Global Operations".
    const next = pool.find((l) => l.index === titlePick.l.index + 1 && !used.has(l.index));
    if (next && !department) {
      const dept = departmentOf(next.text);
      if (dept) {
        used.add(next.index);
        result.department = { value: dept, confidence: 0.75, lines: [next.index] };
      } else if (designationScore(next.text) >= 1 && companyScore(next.text, hints) < 1.2 && next.text.split(' ').length <= 4) {
        used.add(next.index);
        value = `${value}, ${next.text}`;
      }
    }
    result.jobTitle = {
      value,
      confidence: Math.min(0.95, 0.55 + titlePick.s * 0.15),
      lines: [titlePick.l.index],
    };
    if (department) result.department = { value: department, confidence: 0.75, lines: [titlePick.l.index] };
  }

  const companyPick = companies.find((c) => !used.has(c.l.index));
  if (companyPick) {
    used.add(companyPick.l.index);
    result.company = {
      value: companyPick.l.text.replace(/\s+/g, ' ').trim(),
      confidence: Math.min(0.95, 0.45 + companyPick.s * 0.15),
      lines: [companyPick.l.index],
    };
  }

  if (!result.department) {
    const dept = pool.find((l) => !used.has(l.index) && departmentOf(l.text));
    if (dept) {
      used.add(dept.index);
      result.department = { value: departmentOf(dept.text)!, confidence: 0.6, lines: [dept.index] };
    }
  }

  // Fallbacks derived from the e-mail address, flagged as low confidence.
  if (!result.fullName) {
    const local = hints.emailLocals.find((l) => /^[a-z]{2,}[._-][a-z]{2,}$/i.test(l));
    if (local) {
      const full = titleCase(local.replace(/[._-]+/g, ' '));
      result.fullName = { value: full, confidence: 0.3, lines: [] };
      Object.assign(result, splitName(full));
    }
  }
  if (!result.company && hints.domainLabels[0]) {
    // Prefer a prominent unused line, otherwise the capitalised domain label.
    const prominent = pool
      .filter((l) => !used.has(l.index) && l.relSize >= 1.3 && l.text.split(' ').length <= 5 && !/\d/.test(l.text))
      .sort((a, b) => b.relSize - a.relSize)[0];
    if (prominent) {
      used.add(prominent.index);
      result.company = { value: prominent.text, confidence: 0.45, lines: [prominent.index] };
    } else {
      result.company = { value: titleCase(hints.domainLabels[0]), confidence: 0.3, lines: [] };
    }
  }

  return result;
}
