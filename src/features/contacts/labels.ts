import type { EmailKind, LeadRating, PhoneKind, SocialKind } from '@/types/models';

export const PHONE_KIND_LABELS: Record<PhoneKind, string> = {
  mobile: 'Mobile',
  work: 'Work',
  office: 'Office',
  home: 'Home',
  fax: 'Fax',
  whatsapp: 'WhatsApp',
  tollfree: 'Toll-free',
  other: 'Other',
};

export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  work: 'Work',
  personal: 'Personal',
  other: 'Other',
};

export const SOCIAL_KIND_LABELS: Record<SocialKind, string> = {
  linkedin: 'LinkedIn',
  twitter: 'X (Twitter)',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  github: 'GitHub',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  other: 'Other',
};

/** Lead priority. Stored as hot / warm / cold; shown as High / Medium / Low. */
export const LEAD_LABELS: Record<LeadRating, string> = { hot: 'High', warm: 'Medium', cold: 'Low' };
