import type { MessageTemplate, TemplateChannel } from '@/types/models';

/**
 * Message templates. Built-in ones live in code (they are not synced, so they
 * can be improved in app updates); the user's own are stored and synced.
 * Text is filled in locally from placeholders — nothing is generated.
 */

export const PLACEHOLDERS = [
  { key: 'first_name', label: 'Their first name' },
  { key: 'name', label: 'Their full name' },
  { key: 'company', label: 'Their company' },
  { key: 'event', label: 'Event you met at' },
  { key: 'my_name', label: 'Your name' },
  { key: 'my_company', label: 'Your company' },
  { key: 'my_phone', label: 'Your phone' },
  { key: 'my_card_link', label: 'Your digital card link' },
] as const;

export type PlaceholderKey = (typeof PLACEHOLDERS)[number]['key'];
export type TemplateValues = Partial<Record<PlaceholderKey, string>>;

const now = '2026-01-01T00:00:00.000Z';
const builtin = (id: string, name: string, channel: TemplateChannel, body: string, subject = ''): MessageTemplate => ({
  id: `builtin:${id}`,
  name,
  channel,
  subject,
  body,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
});

export const BUILTIN_TEMPLATES: MessageTemplate[] = [
  builtin(
    'nice-to-meet',
    'Nice to meet you',
    'any',
    'Hi {first_name}, it was great meeting you at {event}. This is {my_name} from {my_company}. Let me know a good time to connect.',
    'Great meeting you at {event}',
  ),
  builtin(
    'share-card',
    'Share my card',
    'any',
    'Hi {first_name}, here are my contact details: {my_card_link}\n\n{my_name}\n{my_company}',
    'My contact details',
  ),
  builtin(
    'brochure',
    'Sending brochure',
    'any',
    'Hi {first_name}, as discussed, I am sharing our brochure. Happy to answer any questions.\n\nRegards,\n{my_name}, {my_company}',
    'Brochure from {my_company}',
  ),
  builtin(
    'follow-up',
    'Follow-up',
    'any',
    'Hi {first_name}, following up on our conversation about {company}\'s requirements. Would you have 15 minutes this week?',
    'Following up',
  ),
  builtin(
    'thank-you',
    'Thank you',
    'any',
    'Hi {first_name}, thank you for your time today. I will share the details we discussed shortly.\n\n{my_name}',
    'Thank you',
  ),
];

export function isBuiltinTemplate(id: string): boolean {
  return id.startsWith('builtin:');
}

/** Built-ins first, then the user's own, filtered to the channel. */
export function templatesFor(channel: Exclude<TemplateChannel, 'any'>, own: MessageTemplate[]): MessageTemplate[] {
  return [...BUILTIN_TEMPLATES, ...own].filter((t) => t.channel === 'any' || t.channel === channel);
}

/**
 * Replaces {placeholders}. Unknown placeholders are left as typed. A known
 * placeholder with no value is removed along with doubled spaces and
 * dangling punctuation it leaves behind, e.g. "at {event}." → "." is avoided
 * by dropping " at ".
 */
export function renderTemplate(text: string, values: TemplateValues): string {
  const known = new Set<string>(PLACEHOLDERS.map((p) => p.key));
  let out = text.replace(/(?:[ \t]+(?:at|from|of)[ \t]+|,[ \t]*)\{(\w+)\}/gi, (m, key: string) =>
    known.has(key) && !values[key as PlaceholderKey]?.trim() ? '' : m,
  );
  out = out.replace(/\{(\w+)\}/g, (m, key: string) => {
    if (!known.has(key)) return m;
    return values[key as PlaceholderKey]?.trim() ?? '';
  });
  return out
    .replace(/[ \t]+([,.!?])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]*,\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Placeholders a template uses that have no value — shown as a hint before sending. */
export function missingValues(text: string, values: TemplateValues): PlaceholderKey[] {
  const known = new Set<string>(PLACEHOLDERS.map((p) => p.key));
  const keys = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => known.has(k)) as PlaceholderKey[];
  return [...new Set(keys)].filter((k) => !values[k]?.trim());
}

export function firstName(fullName: string, firstNameField: string): string {
  return firstNameField.trim() || fullName.trim().split(/\s+/)[0] || '';
}
