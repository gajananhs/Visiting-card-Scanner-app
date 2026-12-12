import type { OcrDocument } from '@/features/ocr/parser/types';

import {
  findDate,
  findTimes,
  findUrls,
  mergeScans,
  missingFields,
  parseEventPoster,
  parseEventQr,
} from '../posterParse';

const TODAY = new Date('2026-12-12T00:00:00Z');

/** Builds an OCR document; `h` is the printed text height (bigger = title). */
function doc(lines: [text: string, h?: number, block?: number][]): OcrDocument {
  let top = 0;
  return {
    text: lines.map((l) => l[0]).join('\n'),
    lines: lines.map(([text, h = 20, block], i) => {
      const line = { text, blockIndex: block ?? i, frame: { left: 10, top, width: 300, height: h } };
      top += h + 8;
      return line;
    }),
  };
}

describe('findDate', () => {
  it.each([
    ['12 March 2026', { start: { y: 2026, m: 3, d: 12 } }],
    ['Saturday, 14th Feb 2027', { start: { y: 2027, m: 2, d: 14 } }],
    ['March 5, 2027', { start: { y: 2027, m: 3, d: 5 } }],
    ['2027-01-20', { start: { y: 2027, m: 1, d: 20 } }],
    ['12/03/2027', { start: { y: 2027, m: 3, d: 12 } }],
    ['12-14 March 2027', { start: { y: 2027, m: 3, d: 12 }, end: { y: 2027, m: 3, d: 14 } }],
    ['Jan 30 - Feb 2, 2027', { start: { y: 2027, m: 1, d: 30 }, end: { y: 2027, m: 2, d: 2 } }],
  ])('reads %s', (text, expected) => {
    expect(findDate(text)).toEqual(expected);
  });

  it('ignores lines without a date', () => {
    expect(findDate('Hall 3, Booth 42')).toBeNull();
    expect(findDate('Call +91 98765 43210')).toBeNull();
  });
});

describe('findTimes', () => {
  it.each([
    ['10:00 AM - 5:30 PM', { start: '10:00', end: '17:30' }],
    ['Time: 10 am to 6 pm', { start: '10:00', end: '18:00' }],
    ['09:30 – 17:00 hrs', { start: '09:30', end: '17:00' }],
    ['Doors open 6.30 pm', { start: '18:30' }],
    ['11 - 4 pm', { start: '11:00', end: '16:00' }],
  ])('reads %s', (text, expected) => {
    expect(findTimes(text)).toEqual(expected);
  });

  it('does not read bare numbers or dates as times', () => {
    expect(findTimes('Hall 3, Booth 42')).toBeNull();
    expect(findTimes('12/03/2027')).toBeNull();
  });
});

describe('findUrls', () => {
  it('normalises bare domains and skips email addresses', () => {
    expect(findUrls('Visit www.example.org or write to hello@example.org')).toEqual(['https://www.example.org']);
    expect(findUrls('Register: https://forms.gle/AbCdEf123.')).toEqual(['https://forms.gle/AbCdEf123']);
  });
});

describe('parseEventPoster', () => {
  const poster = doc([
    ['Organised by Example Makers Guild', 18],
    ['DEVTOOLS', 64, 1],
    ['SUMMIT 2027', 60, 1],
    ['14-15 March 2027', 26],
    ['10:00 AM - 6:00 PM', 22],
    ['Venue: Example Convention Centre', 22],
    ['42 Sample Road, Indiranagar', 18, 7],
    ['Bengaluru 560038', 18, 7],
    ['Two days of talks, workshops and demos for builders.', 16],
    ['Register now: https://forms.gle/AbCdEf123', 18],
    ['www.devtools-summit.example.com', 16],
    ['Contact: hello@example.com | +91 98765 43210', 16],
  ]);

  it('extracts the printed details', () => {
    const r = parseEventPoster(poster, { today: TODAY });
    expect(r).toMatchObject({
      name: 'DEVTOOLS SUMMIT 2027',
      organizer: 'Example Makers Guild',
      startsOn: '2027-03-14',
      endsOn: '2027-03-15',
      startTime: '10:00',
      endTime: '18:00',
      venue: 'Example Convention Centre',
      address: '42 Sample Road, Indiranagar, Bengaluru 560038',
      city: 'Bengaluru',
      registrationUrl: 'https://forms.gle/AbCdEf123',
      website: 'https://www.devtools-summit.example.com',
      contactEmail: 'hello@example.com',
      contactPhone: '+91 98765 43210',
      description: 'Two days of talks, workshops and demos for builders.',
    });
    expect(r.notes).toEqual([]);
    expect(missingFields(r)).toEqual([]);
  });

  it('leaves fields empty instead of guessing', () => {
    const r = parseEventPoster(doc([['Open Mic Night', 50], ['Bring your guitar', 18]]), { today: TODAY });
    expect(r.name).toBe('Open Mic Night');
    expect(r.startsOn).toBeUndefined();
    expect(r.venue).toBeUndefined();
    expect(r.registrationUrl).toBeUndefined();
    expect(missingFields(r)).toEqual(['startsOn', 'startTime', 'venue', 'city', 'registrationUrl']);
  });

  it('flags a year that was not printed', () => {
    const past = parseEventPoster(doc([['Meetup', 40], ['5 March', 20]]), { today: TODAY });
    expect(past.startsOn).toBe('2027-03-05');
    expect(past.notes[0]).toMatch(/year/);
    const later = parseEventPoster(doc([['Meetup', 40], ['20 Dec', 20]]), { today: TODAY });
    expect(later.startsOn).toBe('2026-12-20');
  });

  it('works without text geometry', () => {
    const r = parseEventPoster({
      text: '',
      lines: [
        { text: 'Startup Mixer', blockIndex: 0 },
        { text: 'Friday, 8 Jan 2027, 7 pm', blockIndex: 1 },
      ],
    });
    expect(r).toMatchObject({ name: 'Startup Mixer', startsOn: '2027-01-08', startTime: '19:00' });
  });
});

describe('parseEventQr', () => {
  it('reads an iCalendar event', () => {
    const ics = [
      'BEGIN:VEVENT',
      'SUMMARY:Sample Product Launch',
      'DTSTART:20270210T143000',
      'DTEND:20270210T170000',
      'LOCATION:Example Hall\\, 12 Test Street\\, Pune 411001',
      'URL:https://tickets.example.com/launch',
      'ORGANIZER;CN=Example Co:mailto:events@example.com',
      'DESCRIPTION:Hands-on demos',
      'END:VEVENT',
    ].join('\n');
    expect(parseEventQr(ics)).toMatchObject({
      name: 'Sample Product Launch',
      startsOn: '2027-02-10',
      startTime: '14:30',
      endTime: '17:00',
      venue: 'Example Hall',
      address: '12 Test Street, Pune 411001',
      city: 'Pune',
      organizer: 'Example Co',
      contactEmail: 'events@example.com',
      registrationUrl: 'https://tickets.example.com/launch',
      description: 'Hands-on demos',
    });
  });

  it('treats a bare link as a link to confirm, classifying registration links', () => {
    expect(parseEventQr('https://www.eventbrite.com/e/123')).toEqual({
      links: ['https://www.eventbrite.com/e/123'],
      notes: [],
      registrationUrl: 'https://www.eventbrite.com/e/123',
    });
    expect(parseEventQr('https://example.org/about')).toEqual({
      links: ['https://example.org/about'],
      notes: [],
      website: 'https://example.org/about',
    });
  });

  it('rejects non-web links', () => {
    expect(parseEventQr('javascript:alert(1)').registrationUrl).toBeUndefined();
    expect(parseEventQr('javascript:alert(1)').website).toBeUndefined();
  });

  it('merges a QR into a poster scan without overwriting', () => {
    const merged = mergeScans(
      { links: [], notes: [], name: 'From poster', website: 'https://a.example.com' },
      parseEventQr('https://forms.gle/Xyz'),
    );
    expect(merged).toMatchObject({ name: 'From poster', website: 'https://a.example.com', registrationUrl: 'https://forms.gle/Xyz' });
    expect(merged.links).toEqual(['https://forms.gle/Xyz']);
  });
});
