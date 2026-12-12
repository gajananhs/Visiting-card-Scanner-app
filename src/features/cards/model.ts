import type {
  CardFieldKey,
  CardFields,
  CardKind,
  CardTemplateId,
  CardTheme,
  CardVisibility,
  DigitalCard,
} from '@/types/models';

export const emptyCardFields = (): CardFields => ({
  fullName: '',
  designation: '',
  company: '',
  phone: '',
  whatsapp: '',
  email: '',
  website: '',
  address: '',
  linkedin: '',
  instagram: '',
  facebook: '',
  twitter: '',
  bio: '',
  links: [],
});

export const defaultCardTheme = (): CardTheme => ({
  templateId: 'minimal',
  accentColor: '#0D8A72',
  font: 'sans',
  align: 'left',
  dark: false,
});

/**
 * Privacy-first defaults: contact channels are public, but the postal address
 * and WhatsApp number stay private until the user opts in.
 */
export const defaultVisibility = (): CardVisibility => ({
  fullName: true,
  designation: true,
  company: true,
  phone: true,
  whatsapp: false,
  email: true,
  website: true,
  address: false,
  linkedin: true,
  instagram: true,
  facebook: true,
  twitter: true,
  bio: true,
  links: true,
  photo: true,
  logo: true,
});

export const cardDefaults = () => ({
  theme: defaultCardTheme(),
  fields: emptyCardFields(),
  visibility: defaultVisibility(),
});

export const CARD_KINDS: { kind: CardKind; label: string; description: string; template: CardTemplateId }[] = [
  { kind: 'personal', label: 'Personal', description: 'Your own contact details', template: 'minimal' },
  { kind: 'company', label: 'Company', description: 'Branded with your company logo', template: 'executive' },
  { kind: 'freelance', label: 'Freelance', description: 'Showcase your work and links', template: 'studio' },
];

export interface TemplateMeta {
  id: CardTemplateId;
  name: string;
  description: string;
}

export const TEMPLATES: TemplateMeta[] = [
  { id: 'minimal', name: 'Minimal Professional', description: 'Clean white card with an accent rule' },
  { id: 'split', name: 'Modern Corporate', description: 'Colour panel with photo and logo' },
  { id: 'executive', name: 'Executive Dark', description: 'Dark, understated and formal' },
  { id: 'classic', name: 'Elegant Light', description: 'Centred, logo-first layout on ivory' },
  { id: 'gradient', name: 'Creative Gradient', description: 'Bold gradient from your accent colour' },
  { id: 'tech', name: 'Tech Professional', description: 'Terminal-inspired with monospace details' },
  { id: 'premium', name: 'Premium Business', description: 'Deep tinted surface with an accent corner' },
  { id: 'minimalist', name: 'Modern Minimalist', description: 'Oversized name, lots of white space' },
  { id: 'studio', name: 'Studio', description: 'Large photo header for creatives' },
];

export const FIELD_LABELS: Record<CardFieldKey, string> = {
  fullName: 'Full name',
  designation: 'Designation',
  company: 'Company',
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  email: 'Email',
  website: 'Website',
  address: 'Address',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  facebook: 'Facebook',
  twitter: 'X (Twitter)',
  bio: 'About',
  links: 'Other links',
  photo: 'Profile photo',
  logo: 'Company logo',
};

/** Returns a copy of the card's fields with private fields blanked out. */
export function publicFields(card: Pick<DigitalCard, 'fields' | 'visibility'>): CardFields {
  const out = emptyCardFields();
  (Object.keys(out) as (keyof CardFields)[]).forEach((key) => {
    if (!card.visibility[key]) return;
    (out as unknown as Record<string, unknown>)[key] = card.fields[key];
  });
  return out;
}

export function cardDisplayName(card: Pick<DigitalCard, 'fields' | 'label'>): string {
  return card.fields.fullName || card.label || 'My card';
}

/** Filled-in fields with their public/private state, for the preview step. */
export function visibilitySummary(card: DigitalCard): { key: CardFieldKey; value: string; isPublic: boolean }[] {
  const rows: { key: CardFieldKey; value: string; isPublic: boolean }[] = [];
  (Object.keys(FIELD_LABELS) as CardFieldKey[]).forEach((k) => {
    let value = '';
    if (k === 'photo') value = card.photoLocalUri || card.photoUrl ? 'Added' : '';
    else if (k === 'logo') value = card.logoLocalUri || card.logoUrl ? 'Added' : '';
    else if (k === 'links') value = card.fields.links.length ? `${card.fields.links.length} link(s)` : '';
    else value = String(card.fields[k] ?? '').trim();
    if (value) rows.push({ key: k, value: value.replace(/\s*\n\s*/g, ', '), isPublic: Boolean(card.visibility[k]) });
  });
  return rows;
}
