import { z } from 'zod';

import type { DigitalCard } from '@/types/models';

/**
 * Card builder form. Validation is lenient on purpose (people type handles,
 * bare domains and Indian numbers in many formats) but rejects values that
 * would produce broken links on the public page.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const URLISH_RE = /^(https?:\/\/)?[^\s/$.?#][^\s]*\.[^\s]{2,}$/i;

const optionalText = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`);

export const cardFormSchema = z.object({
  label: z.string().trim().min(1, 'Give this card a name').max(40, 'Keep it under 40 characters'),
  kind: z.enum(['personal', 'company', 'freelance']),
  isActive: z.boolean(),
  theme: z.object({
    templateId: z.enum(['minimal', 'executive', 'split', 'studio', 'classic']),
    accentColor: z.string().regex(HEX_RE, 'Pick a colour'),
    font: z.enum(['sans', 'serif', 'mono']),
    align: z.enum(['left', 'center']),
    dark: z.boolean(),
  }),
  fields: z.object({
    fullName: optionalText(80).min(1, 'Your name is shown on the card'),
    designation: optionalText(80),
    company: optionalText(100),
    phone: optionalText(30).refine((v) => v === '' || v.replace(/\D/g, '').length >= 6, 'Phone number looks too short'),
    whatsapp: optionalText(30).refine((v) => v === '' || v.replace(/\D/g, '').length >= 6, 'WhatsApp number looks too short'),
    email: optionalText(120).refine((v) => v === '' || EMAIL_RE.test(v), 'Enter a valid email address'),
    website: optionalText(200).refine((v) => v === '' || URLISH_RE.test(v), 'Enter a website like company.com'),
    address: optionalText(300),
    linkedin: optionalText(200),
    instagram: optionalText(200),
    facebook: optionalText(200),
    twitter: optionalText(200),
    bio: optionalText(400),
    links: z
      .array(
        z.object({
          label: optionalText(40),
          url: z.string().trim().refine((v) => URLISH_RE.test(v), 'Enter a valid link'),
        }),
      )
      .max(8, 'Up to 8 links'),
  }),
  visibility: z.record(z.string(), z.boolean()),
  photoLocalUri: z.string().nullable(),
  logoLocalUri: z.string().nullable(),
});

export type CardFormValues = z.infer<typeof cardFormSchema>;

export function toFormValues(card: DigitalCard): CardFormValues {
  return {
    label: card.label,
    kind: card.kind,
    isActive: card.isActive,
    theme: { ...card.theme },
    fields: { ...card.fields, links: card.fields.links.map((l) => ({ ...l })) },
    visibility: { ...card.visibility },
    photoLocalUri: card.photoLocalUri,
    logoLocalUri: card.logoLocalUri,
  };
}

export function applyFormValues(card: DigitalCard, v: CardFormValues): DigitalCard {
  return {
    ...card,
    label: v.label.trim(),
    kind: v.kind,
    isActive: v.isActive,
    theme: v.theme,
    fields: {
      ...v.fields,
      links: v.fields.links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
    },
    visibility: { ...card.visibility, ...v.visibility } as DigitalCard['visibility'],
    photoLocalUri: v.photoLocalUri,
    logoLocalUri: v.logoLocalUri,
  };
}

/** First validation message in a nested RHF errors object, for a toast. */
export function firstErrorMessage(errors: unknown): string | null {
  if (!errors || typeof errors !== 'object') return null;
  const e = errors as Record<string, unknown>;
  if (typeof e.message === 'string' && e.message) return e.message;
  for (const key of Object.keys(e)) {
    if (key === 'ref') continue;
    const m = firstErrorMessage(e[key]);
    if (m) return m;
  }
  return null;
}
