import { z } from 'zod';

import type { ContactDraft } from '@/types/models';

/**
 * Validation for the contact editor (manual entry and scan review).
 * Rules are deliberately forgiving: business cards are messy, so only values
 * that would clearly break calling / emailing are rejected.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const phone = z.object({
  kind: z.enum(['mobile', 'work', 'office', 'home', 'fax', 'whatsapp', 'tollfree', 'other']),
  value: z
    .string()
    .trim()
    .refine((v) => v === '' || v.replace(/\D/g, '').length >= 5, 'Phone number looks too short'),
  e164: z.string().optional(),
});

const email = z.object({
  kind: z.enum(['work', 'personal', 'other']),
  value: z
    .string()
    .trim()
    .refine((v) => v === '' || EMAIL_RE.test(v), 'Enter a valid email address'),
});

export const contactDraftSchema = z
  .object({
    prefix: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    fullName: z.string().trim().max(160, 'Name is too long'),
    jobTitle: z.string().max(160),
    department: z.string().max(160),
    company: z.string().max(200),
    phones: z.array(phone),
    emails: z.array(email),
    websites: z.array(z.object({ value: z.string().trim() })),
    socials: z.array(
      z.object({
        kind: z.enum(['linkedin', 'twitter', 'instagram', 'facebook', 'youtube', 'github', 'whatsapp', 'telegram', 'other']),
        value: z.string().trim(),
      }),
    ),
    address: z.object({
      street: z.string(),
      city: z.string(),
      state: z.string(),
      postalCode: z.string(),
      country: z.string(),
    }),
    customFields: z.array(z.object({ label: z.string(), value: z.string() })),
    notes: z.string().max(10_000),
    category: z.string(),
    isFavorite: z.boolean(),
    leadRating: z.enum(['hot', 'warm', 'cold']).nullable(),
    source: z.enum(['scan', 'manual', 'import_csv', 'import_device', 'qr', 'merge']),
    metAt: z.string().max(200),
    metOn: z.string().nullable(),
    avatarUri: z.string().nullable(),
    rawOcrText: z.string(),
  })
  .refine(
    (d) =>
      d.fullName.trim() !== '' ||
      d.company.trim() !== '' ||
      d.phones.some((p) => p.value.trim()) ||
      d.emails.some((e) => e.value.trim()),
    { message: 'Add at least a name, company, phone or email', path: ['fullName'] },
  );

export type ContactDraftErrors = Partial<Record<string, string>>;

/** Flattens zod issues to `path → message`, e.g. `emails.0.value`. */
export function validateDraft(draft: ContactDraft): { ok: boolean; errors: ContactDraftErrors } {
  const res = contactDraftSchema.safeParse(draft);
  if (res.success) return { ok: true, errors: {} };
  const errors: ContactDraftErrors = {};
  for (const issue of res.error.issues) {
    const key = issue.path.join('.');
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}
