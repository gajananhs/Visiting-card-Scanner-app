import type { CountryCode } from 'libphonenumber-js';

import { extractAddress, scoreAddressLine } from './address';
import { FREE_EMAIL_DOMAINS, LABEL_PATTERN } from './dictionaries';
import { extractEntities } from './entities';
import { dedupePhones, extractEmails, extractPhones, extractTaxIds, extractWeb } from './contactPoints';
import { segmentsOf, toLines } from './normalize';
import type { Line, OcrDocument, ParsedCard, ScoredEmail, ScoredPhone, ScoredSocial, ScoredWebsite } from './types';

export * from './types';
export { toDraft, fieldConfidences } from './toDraft';

const TRAILING_LABEL =
  /(?:^|[\s,.;:|])(?:mob(?:ile)?|cell|ph(?:one)?|tel(?:ephone)?|fax|e-?mail|web(?:site)?|whats ?app)\s*(?:no\.?)?\s*[:.\-–=/]*\s*$/i;

export interface ParseOptions {
  defaultCountry?: CountryCode;
}

function registrableLabel(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, '').split('.');
  // acme.co.in → acme ; acme.com → acme
  if (parts.length >= 3 && ['co', 'org', 'net', 'gov', 'ac', 'edu', 'com'].includes(parts[parts.length - 2])) {
    return parts[parts.length - 3];
  }
  return parts.length >= 2 ? parts[parts.length - 2] : parts[0];
}

/**
 * Parses OCR text from a business card into structured contact fields.
 *
 * Pipeline: lines → contact points (e-mail, web, social, phone, tax ids) →
 * postal address → name / designation / company / department → leftovers.
 * Every field carries a 0…1 confidence and the source lines, so the review
 * screen can highlight what needs checking. Nothing is saved automatically.
 */
export function parseBusinessCard(doc: OcrDocument, opts: ParseOptions = {}): ParsedCard {
  const defaultCountry = opts.defaultCountry ?? 'IN';
  const lines = toLines(doc);

  const phones: ScoredPhone[] = [];
  const emails: ScoredEmail[] = [];
  const websites: ScoredWebsite[] = [];
  const socials: ScoredSocial[] = [];
  const customFields: ParsedCard['customFields'] = [];
  /** Text remaining on each line after contact points were removed. */
  const remainder = new Map<number, string>();

  for (const line of lines) {
    const leftovers: string[] = [];
    for (const segment of segmentsOf(line.text)) {
      let rest = segment;
      const tax = extractTaxIds(rest);
      tax.fields.forEach((f) => customFields.push({ ...f, confidence: 0.9 }));
      rest = tax.rest;

      const e = extractEmails(rest, line.index);
      emails.push(...e.emails);
      rest = e.rest;

      const w = extractWeb(rest, line.index);
      websites.push(...w.websites);
      socials.push(...w.socials);
      rest = w.rest;

      // Only hunt for phones in segments with enough digits.
      if ((rest.match(/\d/g) ?? []).length >= 7) {
        const p = extractPhones(rest, line.index, defaultCountry);
        phones.push(...p.phones);
        rest = p.rest;
      }

      // A label left behind after its value was taken, e.g. "Bengaluru 560011. Mob:".
      if (rest !== segment) rest = rest.replace(TRAILING_LABEL, '');
      rest = rest.replace(LABEL_PATTERN, '').replace(/^[\s,;:|.-]+|[\s,;:|-]+$/g, '').trim();
      if (rest && /\p{L}{2}|\d/u.test(rest)) leftovers.push(rest);
    }
    if (leftovers.length) remainder.set(line.index, leftovers.join(' '));
  }

  const indianContext =
    defaultCountry === 'IN' || phones.some((p) => p.e164?.startsWith('+91')) || websites.some((w) => /\.in$/.test(w.value));

  // Address from the leftover text of each line.
  const addressCandidates = lines
    .filter((l) => remainder.has(l.index) && l.script === 'latin')
    .map((l) => ({ index: l.index, text: remainder.get(l.index)!, blockIndex: l.blockIndex, frame: l.frame }));
  const contactFrames = lines.filter((l) => !remainder.has(l.index) && l.frame).map((l) => l.frame!);
  const address = extractAddress(addressCandidates, { indianContext }, contactFrames);
  const addressLines = new Set(address?.lines ?? []);

  // Entities from what is left.
  const entityLines: Line[] = lines
    .filter((l) => remainder.has(l.index) && !addressLines.has(l.index))
    .map((l) => ({ ...l, text: remainder.get(l.index)! }));

  const domainHosts = [
    ...emails.map((e) => e.value.split('@')[1] ?? '').filter((d) => d && !FREE_EMAIL_DOMAINS.has(d)),
    ...websites.map((w) => w.value.split('/')[0]),
  ];
  const entities = extractEntities(entityLines, {
    emailLocals: emails.map((e) => e.value.split('@')[0] ?? ''),
    domainLabels: [...new Set(domainHosts.map(registrableLabel).filter((l) => l.length >= 3))],
  });

  const unassigned = entityLines
    .filter((l) => !entities.used.has(l.index))
    // Short address-ish fragments that did not join the address are still offered.
    .filter((l) => l.text.length >= 2 || scoreAddressLine(l.text) > 0)
    .map((l) => ({ text: l.text, line: l.index }));

  return {
    prefix: entities.prefix,
    fullName: entities.fullName,
    firstName: entities.firstName,
    lastName: entities.lastName,
    jobTitle: entities.jobTitle,
    department: entities.department,
    company: entities.company,
    phones: dedupePhones(phones),
    emails: dedupeBy(emails, (e) => e.value),
    websites: dedupeBy(websites, (w) => w.value.replace(/^www\./, '')),
    socials: dedupeBy(socials, (s) => s.value.toLowerCase()),
    address,
    customFields: dedupeBy(
      entities.qualifications
        ? [...customFields, { label: 'Qualifications', value: entities.qualifications.value, confidence: entities.qualifications.confidence }]
        : customFields,
      (f) => `${f.label}:${f.value}`,
    ),
    unassigned,
    rawText: lines.map((l) => l.text).join('\n'),
    lines,
  };
}

function dedupeBy<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = key(i);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
