import type { OcrDocument } from '@/features/ocr/parser/types';

/**
 * Reads event details from the text of an event poster (on-device OCR) or the
 * payload of an event QR code. Pure and offline — unit tested.
 *
 * It only ever copies what is printed: a field the poster does not show stays
 * empty, so the review form can flag it as missing. The one inference is a date
 * printed without a year, which is reported in `notes` for the user to check.
 */

export const EVENT_SCAN_FIELDS = [
  'name',
  'organizer',
  'startsOn',
  'endsOn',
  'startTime',
  'endTime',
  'venue',
  'address',
  'city',
  'website',
  'registrationUrl',
  'contactPhone',
  'contactEmail',
  'description',
] as const;
export type EventScanField = (typeof EVENT_SCAN_FIELDS)[number];

/** Dates are `YYYY-MM-DD`, times `HH:MM` (24 h). Missing fields are absent. */
export type EventScan = Partial<Record<EventScanField, string>> & {
  /** Every link found, in reading order (registration links first). */
  links: string[];
  /** Things the user should double-check (e.g. a year that was not printed). */
  notes: string[];
};

/** Fields the review form highlights when the scan could not find them. */
export const KEY_EVENT_FIELDS: EventScanField[] = ['name', 'startsOn', 'startTime', 'venue', 'city', 'registrationUrl'];

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DAY_RE = '(\\d{1,2})(?:st|nd|rd|th)?';
const RANGE_SEP = '\\s*(?:-|–|—|to|&|and)\\s*';

const REGISTRATION_HINT =
  /\b(regist(?:er|ration)|rsvp|tickets?|book(?:ing)?|sign\s?up|enrol+|apply|passes?)\b|eventbrite\.|forms\.gle|docs\.google\.com\/forms|konfhub\.|townscript\.|lu\.ma\/|meetup\.com|allevents\.|bookmyshow\.|insider\.in|zoom\.us\/webinar|airmeet\.|hopin\.|tally\.so|typeform\.com/i;
const ORGANIZER_RE =
  /^(?:an?\s+(?:event|initiative)\s+(?:by|of)|organi[sz]ed\s+by|organi[sz]er[s]?|presented\s+by|hosted\s+by|host(?:s|ed)?|brought\s+to\s+you\s+by|conducted\s+by|in\s+association\s+with)\s*[:\-–]?\s*(.*)$/i;
const VENUE_LABEL_RE = /^(?:venue|location|where|place|at)\s*[:\-–]\s*(.*)$/i;
const ADDRESS_LABEL_RE = /^(?:address|addr\.?)\s*[:\-–]\s*(.*)$/i;
const VENUE_WORDS =
  /\b(hall|centre|center|convention|auditorium|hotel|expo|exhibition|grounds?|campus|tower|plaza|stadium|arena|banquet|club|resort|park|pavilion|institute|university|college|bhavan|bhawan|mandapam|complex|coworking|hub|theatre|theater)\b/i;
const STREET_WORDS =
  /\b(road|rd\.?|street|st\.|lane|ln\.?|avenue|ave\.?|marg|nagar|layout|sector|block|phase|floor|cross|main|highway|hwy|colony|enclave|opp\.?|near|behind|plot|no\.)\b/i;
const PIN_RE = /\b\d{3}\s?\d{3}\b/;
const LABEL_ONLY = /^(?:date|dates|time|timings?|when|venue|location|where|register|registration|contact|organi[sz]ed by|about)\s*:?\s*$/i;

/* --------------------------------- helpers -------------------------------- */

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function validDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function fullYear(y: string | undefined): number | null {
  if (!y) return null;
  const n = Number(y);
  return y.length === 2 ? 2000 + n : n;
}

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[\s:\-–|•·,]+|[\s:\-–|•·,]+$/g, '').trim();
}

export function normalizeUrl(raw: string): string | null {
  let u = raw.trim().replace(/[),.;:!?'"\]]+$/, '');
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) {
    if (!/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:[/?#].*)?$/i.test(u)) return null;
    u = `https://${u}`;
  }
  try {
    const url = new URL(u);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString().replace(/\/$/, url.pathname === '/' && !url.search && !url.hash ? '' : '/');
  } catch {
    return null;
  }
}

const URL_RE = /\bhttps?:\/\/[^\s<>"']+|\b(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|co|ai|app|dev|events?|info|biz|me|ly|gle|us|uk|edu|gov|tech|xyz|so|to|live|club)(?:\/[^\s<>"']*)?/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_RE = /(?:\+|\b)\d[\d\s().-]{7,}\d\b/g;

export function findUrls(text: string): string[] {
  const withoutEmails = text.replace(EMAIL_RE, ' ');
  const out: string[] = [];
  for (const m of withoutEmails.matchAll(URL_RE)) {
    const url = normalizeUrl(m[0]);
    if (url && !out.includes(url)) out.push(url);
  }
  return out;
}

function findPhones(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PHONE_RE)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) continue;
    // Skip things that read as a date range or a year span.
    if (/^\d{4}\s*[-–]\s*\d{2,4}$/.test(m[0].trim())) continue;
    const v = m[0].trim();
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

export function isRegistrationUrl(url: string, context = ''): boolean {
  return REGISTRATION_HINT.test(url) || REGISTRATION_HINT.test(context);
}

/* ---------------------------------- dates --------------------------------- */

interface DateHit {
  start: { y: number | null; m: number; d: number };
  end?: { y: number | null; m: number; d: number };
}

/** Finds the first date or date range on a line. Numeric dates are read day-first (dd/mm/yyyy). */
export function findDate(line: string): DateHit | null {
  const s = line.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  let m: RegExpExecArray | null;

  // 2026-03-12
  if ((m = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(s))) {
    return { start: { y: +m[1], m: +m[2], d: +m[3] } };
  }
  // 12-14 march 2026 / 12 march - 14 march 2026 / 30 march - 2 april 2026
  const dmRange = new RegExp(`\\b${DAY_RE}(?:\\s+${MONTH_RE})?${RANGE_SEP}${DAY_RE}\\s+${MONTH_RE}(?:\\s+(\\d{4}|'\\d{2}))?`, 'i');
  if ((m = dmRange.exec(s))) {
    const y = fullYear(m[5]?.replace("'", ''));
    const endMonth = MONTHS[m[4].replace('.', '')];
    const startMonth = m[2] ? MONTHS[m[2].replace('.', '')] : endMonth;
    return { start: { y, m: startMonth, d: +m[1] }, end: { y, m: endMonth, d: +m[3] } };
  }
  // march 12-14 2026 / march 30 - april 2 2026
  const mdRange = new RegExp(`\\b${MONTH_RE}\\s+${DAY_RE}${RANGE_SEP}(?:${MONTH_RE}\\s+)?${DAY_RE}(?:\\s+(\\d{4}))?`, 'i');
  if ((m = mdRange.exec(s))) {
    const y = fullYear(m[5]);
    const startMonth = MONTHS[m[1].replace('.', '')];
    const endMonth = m[3] ? MONTHS[m[3].replace('.', '')] : startMonth;
    return { start: { y, m: startMonth, d: +m[2] }, end: { y, m: endMonth, d: +m[4] } };
  }
  // 12 march 2026
  if ((m = new RegExp(`\\b${DAY_RE}\\s+${MONTH_RE}(?:\\s+(\\d{4}|'\\d{2}))?`, 'i').exec(s))) {
    return { start: { y: fullYear(m[3]?.replace("'", '')), m: MONTHS[m[2].replace('.', '')], d: +m[1] } };
  }
  // march 12 2026
  if ((m = new RegExp(`\\b${MONTH_RE}\\s+${DAY_RE}(?:\\s+(\\d{4}))?\\b`, 'i').exec(s))) {
    return { start: { y: fullYear(m[3]), m: MONTHS[m[1].replace('.', '')], d: +m[2] } };
  }
  // 12/03/2026 – 14/03/2026, 12.03.26
  const num = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b(?:\s*(?:-|–|to)\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b)?/;
  if ((m = num.exec(s))) {
    const start = { y: fullYear(m[3]), m: +m[2], d: +m[1] };
    const end = m[4] ? { y: fullYear(m[6]), m: +m[5], d: +m[4] } : undefined;
    return { start, end };
  }
  return null;
}

/* ---------------------------------- times --------------------------------- */

function to24(h: number, min: number, ampm: string | undefined): string | null {
  let hour = h;
  const a = ampm?.replace(/\./g, '').toLowerCase();
  if (a === 'pm' && hour < 12) hour += 12;
  if (a === 'am' && hour === 12) hour = 0;
  if (hour > 23 || min > 59) return null;
  return `${pad(hour)}:${pad(min)}`;
}

/** Finds a start time (and end time, for a range) on a line. Bare numbers need am/pm or a colon. */
export function findTimes(line: string): { start: string; end?: string } | null {
  const s = line.toLowerCase().replace(/\bnoon\b/g, '12:00 pm').replace(/\bhrs?\b|\bhours\b/g, '');
  const T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?';
  const range = new RegExp(`(?:^|[^\\d/])${T}\\s*(?:-|–|—|to|till|until)\\s*${T}(?![\\d/])`, 'i');
  let m = range.exec(s);
  if (m) {
    const [h1, m1, a1, h2, m2, a2] = [m[1], m[2], m[3], m[4], m[5], m[6]];
    // The end must be unmistakably a time; the start may then be a bare hour ("11 - 4 pm").
    const explicit = Boolean(m2 || a2) && (Boolean(m1 || a1) || Boolean(a2));
    if (explicit) {
      // "10 - 5 pm": the first time takes the second's am/pm unless that would make it later.
      let firstAmPm = a1;
      if (!a1 && a2) {
        const guess = to24(+h1, +(m1 ?? 0), a2);
        const end = to24(+h2, +(m2 ?? 0), a2);
        firstAmPm = guess && end && guess <= end ? a2 : a2.startsWith('p') ? 'am' : 'pm';
      }
      const start = to24(+h1, +(m1 ?? 0), firstAmPm);
      const end = to24(+h2, +(m2 ?? 0), a2);
      if (start && end) return { start, end };
    }
  }
  const single = new RegExp(`(?:^|[^\\d/])${T}(?![\\d/])`, 'gi');
  for (m = single.exec(s); m; m = single.exec(s)) {
    if (!m[2] && !m[3]) continue; // a bare number is not a time
    if (m[2] && !m[3] && /[.]/.test(m[0]) && +m[1] > 23) continue;
    const t = to24(+m[1], +(m[2] ?? 0), m[3]);
    if (t) return { start: t };
  }
  return null;
}

/* ---------------------------------- poster --------------------------------- */

interface PosterLine {
  text: string;
  height: number;
  top: number;
  block: number;
}

function linesOf(doc: OcrDocument): PosterLine[] {
  return doc.lines
    .map((l, i) => ({
      text: clean(l.text),
      height: l.frame?.height ?? 0,
      top: l.frame?.top ?? i,
      block: l.blockIndex,
    }))
    .filter((l) => l.text.length > 0);
}

function resolveDates(hit: DateHit, today: Date, notes: string[]): { startsOn?: string; endsOn?: string } {
  const thisYear = today.getUTCFullYear();
  let y = hit.start.y ?? hit.end?.y ?? null;
  if (y === null) {
    // Not printed: the next occurrence from today. Flagged for the user to confirm.
    const todayIso = today.toISOString().slice(0, 10);
    y = iso(thisYear, hit.start.m, hit.start.d) < todayIso ? thisYear + 1 : thisYear;
    notes.push(`The poster doesn't show the year — ${y} was assumed. Please check the date.`);
  }
  if (!validDate(y, hit.start.m, hit.start.d)) return {};
  const startsOn = iso(y, hit.start.m, hit.start.d);
  if (!hit.end) return { startsOn };
  let ey = hit.end.y ?? y;
  if (!hit.end.y && (hit.end.m < hit.start.m || (hit.end.m === hit.start.m && hit.end.d < hit.start.d))) ey = y + 1;
  if (!validDate(ey, hit.end.m, hit.end.d)) return { startsOn };
  const endsOn = iso(ey, hit.end.m, hit.end.d);
  return endsOn > startsOn ? { startsOn, endsOn } : { startsOn };
}

/** Parses OCR output of an event poster. `today` anchors dates printed without a year. */
export function parseEventPoster(doc: OcrDocument, opts: { today?: Date } = {}): EventScan {
  const today = opts.today ?? new Date();
  const lines = linesOf(doc);
  const out: EventScan = { links: [], notes: [] };
  const used = new Set<number>();
  const text = lines.map((l) => l.text).join('\n');

  // Links, emails, phones.
  const registration: string[] = [];
  const other: string[] = [];
  lines.forEach((l, i) => {
    const urls = findUrls(l.text);
    if (!urls.length) return;
    // A label on the line above ("Register here:") counts, unless that line had its own link.
    const above = lines[i - 1]?.text ?? '';
    const context = `${findUrls(above).length ? '' : above} ${l.text}`;
    for (const u of urls) (isRegistrationUrl(u, context) ? registration : other).push(u);
    const rest = l.text.replace(URL_RE, '').replace(EMAIL_RE, '');
    if (clean(rest.replace(REGISTRATION_HINT, '').replace(/\b(?:at|on|now|here|visit|website|web|link|online|for|free|details)\b/gi, '')).length < 3) used.add(i);
  });
  out.links = [...new Set([...registration, ...other])];
  if (registration[0]) out.registrationUrl = registration[0];
  const site = other.find((u) => u !== out.registrationUrl);
  if (site) out.website = site;

  const emails = [...new Set([...text.matchAll(EMAIL_RE)].map((m) => m[0]))];
  if (emails[0]) out.contactEmail = emails[0];
  const phones = findPhones(text.replace(EMAIL_RE, ' ').replace(URL_RE, ' '));
  if (phones[0]) out.contactPhone = phones[0];
  lines.forEach((l, i) => {
    const stripped = l.text.replace(EMAIL_RE, '').replace(PHONE_RE, '').replace(/\b(?:call|contact|phone|ph|mob(?:ile)?|tel|email|e-mail|whatsapp|for\s+(?:more\s+)?(?:info|details|queries|enquiries))\b\.?/gi, '');
    if ((EMAIL_RE.test(l.text) || findPhones(l.text).length) && clean(stripped).length < 3) used.add(i);
    EMAIL_RE.lastIndex = 0;
  });

  // Dates and times (the first ones found are the event's).
  for (let i = 0; i < lines.length && !out.startsOn; i++) {
    const hit = findDate(lines[i].text);
    if (!hit) continue;
    Object.assign(out, resolveDates(hit, today, out.notes));
    if (out.startsOn) used.add(i);
  }
  for (let i = 0; i < lines.length && !out.startTime; i++) {
    const t = findTimes(lines[i].text);
    if (!t) continue;
    out.startTime = t.start;
    if (t.end) out.endTime = t.end;
    used.add(i);
  }
  lines.forEach((l, i) => {
    if (LABEL_ONLY.test(l.text)) used.add(i);
  });

  // Organizer.
  for (let i = 0; i < lines.length && !out.organizer; i++) {
    const m = ORGANIZER_RE.exec(lines[i].text);
    if (!m) continue;
    const value = clean(m[1]) || clean(lines[i + 1]?.text ?? '');
    if (value && !findUrls(value).length) {
      out.organizer = value;
      used.add(i);
      if (!clean(m[1])) used.add(i + 1);
    }
  }

  // Venue, address, city.
  const takeNext = (i: number) => {
    const next = lines[i + 1];
    return next && !used.has(i + 1) && !findDate(next.text) && !findTimes(next.text) ? next.text : '';
  };
  for (let i = 0; i < lines.length; i++) {
    if (used.has(i)) continue;
    const venue = VENUE_LABEL_RE.exec(lines[i].text);
    if (venue && !out.venue) {
      const value = clean(venue[1]) || takeNext(i);
      if (value) {
        out.venue = value;
        used.add(i);
        if (!clean(venue[1])) used.add(i + 1);
      }
      continue;
    }
    const addr = ADDRESS_LABEL_RE.exec(lines[i].text);
    if (addr && !out.address) {
      const value = clean(addr[1]) || takeNext(i);
      if (value) {
        out.address = value;
        used.add(i);
        if (!clean(addr[1])) used.add(i + 1);
      }
    }
  }
  if (!out.venue) {
    const i = lines.findIndex((l, idx) => !used.has(idx) && VENUE_WORDS.test(l.text) && !STREET_WORDS.test(l.text) && l.text.length <= 80);
    if (i >= 0 && !isTitleCandidate(lines, i)) {
      out.venue = lines[i].text;
      used.add(i);
    }
  }
  if (!out.address) {
    const idx = lines.findIndex((l, i) => !used.has(i) && (STREET_WORDS.test(l.text) || PIN_RE.test(l.text)) && !findDate(l.text) && !findTimes(l.text));
    if (idx >= 0) {
      const parts = [lines[idx].text];
      used.add(idx);
      const next = lines[idx + 1];
      if (next && !used.has(idx + 1) && next.block === lines[idx].block && (PIN_RE.test(next.text) || STREET_WORDS.test(next.text) || /^[A-Za-z .]+,?\s*[A-Za-z .]*$/.test(next.text)) && next.text.length <= 60) {
        parts.push(next.text);
        used.add(idx + 1);
      }
      out.address = parts.join(', ');
    }
  }
  const city = cityFrom(out.address ?? '') ?? cityFrom(out.venue ?? '');
  if (city) out.city = city;

  // Title: the largest remaining text near the top.
  const title = pickTitle(lines, used);
  if (title) out.name = title;

  // Description: remaining sentence-like lines, as printed.
  const desc = lines
    .filter((l, i) => !used.has(i) && l.text.split(' ').length >= 4 && !findUrls(l.text).length)
    .map((l) => l.text)
    .join(' ');
  if (desc.length >= 20) out.description = desc.slice(0, 1000);

  return out;
}

function isTitleCandidate(lines: PosterLine[], i: number): boolean {
  const heights = lines.map((l) => l.height).filter((h) => h > 0);
  if (!heights.length) return false;
  return lines[i].height >= Math.max(...heights) * 0.9;
}

function pickTitle(lines: PosterLine[], used: Set<number>): string | null {
  const candidates = lines
    .map((l, i) => ({ ...l, i }))
    .filter((l) => !used.has(l.i) && /[A-Za-z]/.test(l.text) && !findDate(l.text) && !findTimes(l.text) && !findUrls(l.text).length && l.text.length >= 3);
  if (!candidates.length) return null;
  const hasGeometry = candidates.some((c) => c.height > 0);
  const best = hasGeometry ? candidates.reduce((a, b) => (b.height > a.height * 1.05 ? b : a)) : candidates[0];
  // A big title often wraps: join neighbours of a similar size in the same block.
  const parts = [best];
  for (const dir of [-1, 1]) {
    let j = best.i + dir;
    while (true) {
      const c = candidates.find((x) => x.i === j);
      if (!c || c.block !== best.block || (hasGeometry && Math.abs(c.height - best.height) > best.height * 0.2)) break;
      if (dir < 0) parts.unshift(c);
      else parts.push(c);
      j += dir;
      if (parts.length >= 3) break;
    }
  }
  for (const p of parts) used.add(p.i);
  const title = clean(parts.map((p) => p.text).join(' '));
  return title.length > 140 ? title.slice(0, 140).trim() : title;
}

const CITY_RE =
  /\b(Ahmedabad|Bengaluru|Bangalore|Bhopal|Bhubaneswar|Chandigarh|Chennai|Coimbatore|Delhi|New Delhi|Gurugram|Gurgaon|Goa|Guwahati|Hyderabad|Indore|Jaipur|Kochi|Cochin|Kolkata|Lucknow|Mangaluru|Mangalore|Mumbai|Mysuru|Mysore|Nagpur|Navi Mumbai|Noida|Panaji|Patna|Pune|Surat|Thane|Thiruvananthapuram|Trivandrum|Vadodara|Visakhapatnam|Dubai|Abu Dhabi|Singapore|London|New York|San Francisco|Berlin|Paris|Tokyo|Sydney|Toronto)\b/i;

/** City named in a venue/address line: a known city, else the part before a PIN code. */
export function cityFrom(text: string): string | null {
  if (!text) return null;
  const known = CITY_RE.exec(text);
  if (known) return known[1].replace(/\b\w/g, (c) => c.toUpperCase());
  const pin = /([A-Za-z][A-Za-z .]{2,30}?)\s*[-–,]?\s*\d{3}\s?\d{3}\b/.exec(text);
  if (pin) {
    const parts = pin[1].split(',');
    const c = clean(parts[parts.length - 1]);
    if (c && !STREET_WORDS.test(c)) return c;
  }
  return null;
}

/* ----------------------------------- QR ----------------------------------- */

function icsValue(text: string, key: string): string | null {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const m = new RegExp(`^${key}(?:;[^:\\n]*)?:(.*)$`, 'im').exec(unfolded);
  if (!m) return null;
  return m[1].replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
}

function icsDateTime(v: string | null): { date?: string; time?: string } {
  if (!v) return {};
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/.exec(v);
  if (!m || !validDate(+m[1], +m[2], +m[3])) return {};
  if (m[4] && m[6]) {
    // UTC: show it in the device's time zone.
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    return { date: iso(d.getFullYear(), d.getMonth() + 1, d.getDate()), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  return { date: iso(+m[1], +m[2], +m[3]), time: m[4] ? `${m[4]}:${m[5]}` : undefined };
}

/**
 * Reads an event QR code: an iCalendar VEVENT, a plain link (registration or
 * website — never opened automatically) or free text (parsed like a poster).
 */
export function parseEventQr(data: string, opts: { today?: Date } = {}): EventScan {
  const text = data.trim();
  if (/BEGIN:VEVENT/i.test(text)) {
    const out: EventScan = { links: [], notes: [] };
    const set = (k: EventScanField, v: string | null | undefined) => {
      if (v && v.trim()) out[k] = v.trim();
    };
    set('name', icsValue(text, 'SUMMARY'));
    const start = icsDateTime(icsValue(text, 'DTSTART'));
    const end = icsDateTime(icsValue(text, 'DTEND'));
    set('startsOn', start.date);
    set('startTime', start.time);
    if (end.date && start.date && end.date > start.date && start.time) set('endsOn', end.date);
    set('endTime', end.time);
    const location = icsValue(text, 'LOCATION');
    if (location) {
      const [venue, ...rest] = location.split(/\n|,\s*/);
      set('venue', venue);
      if (rest.length) set('address', rest.join(', '));
      set('city', cityFrom(location));
    }
    set('description', icsValue(text, 'DESCRIPTION'));
    const organizer = /^ORGANIZER(?:;[^:\n]*CN="?([^";:\n]+)"?)?[^:\n]*:(?:mailto:)?(.*)$/im.exec(text);
    if (organizer) {
      set('organizer', organizer[1]);
      if (/@/.test(organizer[2])) set('contactEmail', organizer[2]);
    }
    const url = normalizeUrl(icsValue(text, 'URL') ?? '');
    if (url) {
      out.links.push(url);
      set(isRegistrationUrl(url) ? 'registrationUrl' : 'website', url);
    }
    return out;
  }
  const single = normalizeUrl(text);
  if (single && !/\s/.test(text)) {
    return {
      links: [single],
      notes: [],
      ...(isRegistrationUrl(single) ? { registrationUrl: single } : { website: single }),
    };
  }
  const lines = text.split(/\r?\n/).map((t, i) => ({ text: t, blockIndex: i }));
  return parseEventPoster({ text, lines }, opts);
}

/** Merges a second scan (e.g. the poster's QR) into the first without overwriting what was found. */
export function mergeScans(a: EventScan, b: EventScan): EventScan {
  const out: EventScan = { ...a, links: [...new Set([...a.links, ...b.links])], notes: [...new Set([...a.notes, ...b.notes])] };
  for (const k of EVENT_SCAN_FIELDS) if (!out[k] && b[k]) out[k] = b[k];
  // A registration link from a QR code beats a guessed website link.
  if (b.registrationUrl && !a.registrationUrl) out.registrationUrl = b.registrationUrl;
  return out;
}

export function missingFields(scan: EventScan): EventScanField[] {
  return KEY_EVENT_FIELDS.filter((k) => !scan[k]);
}
