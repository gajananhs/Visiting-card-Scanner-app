import { CARD_TEMPLATE_IDS, type CardFields, type CardTheme, type CardVisibility, type ContactDraft, type SocialKind } from '@/types/models';

import { defaultCardTheme, emptyCardFields } from './model';
import type { CardLike } from './display';

/** Shape returned by the `get_public_card` RPC (only public fields are present). */
export interface PublicCardPayload {
  slug: string;
  kind: string;
  theme: Partial<CardTheme> | null;
  fields: Partial<CardFields> | null;
  photoUrl: string | null;
  logoUrl: string | null;
  updatedAt: string | null;
}

const FIELD_KEYS = Object.keys(emptyCardFields()) as (keyof CardFields)[];

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** Defensive mapping of RPC JSON into something DigitalCardView can render. */
export function publicPayloadToCard(p: PublicCardPayload): CardLike {
  const fields = emptyCardFields();
  const visibility = {} as CardVisibility;
  const src = (p.fields ?? {}) as Record<string, unknown>;
  for (const key of FIELD_KEYS) {
    if (key === 'links') {
      const links = Array.isArray(src.links) ? src.links : [];
      fields.links = links
        .map((l) => ({ label: str((l as Record<string, unknown>)?.label), url: str((l as Record<string, unknown>)?.url) }))
        .filter((l) => l.url);
      visibility.links = fields.links.length > 0;
    } else {
      fields[key] = str(src[key]);
      visibility[key] = fields[key] !== '';
    }
  }
  visibility.photo = Boolean(p.photoUrl);
  visibility.logo = Boolean(p.logoUrl);
  const t = p.theme ?? {};
  const base = defaultCardTheme();
  const theme: CardTheme = {
    templateId: (CARD_TEMPLATE_IDS as readonly string[]).includes(t.templateId as string)
      ? (t.templateId as CardTheme['templateId'])
      : base.templateId,
    accentColor: typeof t.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(t.accentColor) ? t.accentColor : base.accentColor,
    font: t.font === 'serif' || t.font === 'mono' ? t.font : 'sans',
    align: t.align === 'center' ? 'center' : 'left',
    dark: t.dark === true,
  };
  return {
    theme,
    fields,
    visibility,
    photoLocalUri: null,
    photoUrl: p.photoUrl ?? null,
    logoLocalUri: null,
    logoUrl: p.logoUrl ?? null,
  };
}

/** Converts a received card into a contact draft for "Save to contacts". */
export function cardToContactPrefill(card: Pick<CardLike, 'fields'>): Partial<ContactDraft> {
  const f = card.fields;
  const socials: { kind: SocialKind; value: string }[] = [];
  if (f.linkedin) socials.push({ kind: 'linkedin', value: f.linkedin });
  if (f.instagram) socials.push({ kind: 'instagram', value: f.instagram });
  if (f.facebook) socials.push({ kind: 'facebook', value: f.facebook });
  if (f.twitter) socials.push({ kind: 'twitter', value: f.twitter });
  const phones: ContactDraft['phones'] = [];
  if (f.phone) phones.push({ kind: 'mobile', value: f.phone });
  if (f.whatsapp && f.whatsapp.replace(/\D/g, '') !== f.phone.replace(/\D/g, '')) {
    phones.push({ kind: 'whatsapp', value: f.whatsapp });
  }
  return {
    fullName: f.fullName,
    jobTitle: f.designation,
    company: f.company,
    phones,
    emails: f.email ? [{ kind: 'work', value: f.email }] : [],
    websites: [f.website, ...f.links.map((l) => l.url)].filter(Boolean).map((value) => ({ value })),
    socials,
    address: { street: f.address, city: '', state: '', postalCode: '', country: '' },
    notes: f.bio,
    source: 'qr',
  };
}
