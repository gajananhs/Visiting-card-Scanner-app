/**
 * Domain models shared by the local database, sync engine and UI.
 *
 * Timestamps are ISO-8601 strings in UTC. IDs are UUID v4 strings generated on
 * the device so that records can be created offline and synced later.
 */

export type ISODateString = string;

export type PhoneKind = 'mobile' | 'work' | 'office' | 'home' | 'fax' | 'whatsapp' | 'tollfree' | 'other';
export type EmailKind = 'work' | 'personal' | 'other';
export type SocialKind =
  | 'linkedin'
  | 'twitter'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'github'
  | 'whatsapp'
  | 'telegram'
  | 'other';

export interface PhoneEntry {
  kind: PhoneKind;
  /** Display value as typed / recognised. */
  value: string;
  /** E.164 representation when it could be parsed, e.g. `+919845012345`. */
  e164?: string | null;
}

export interface EmailEntry {
  kind: EmailKind;
  value: string;
}

export interface WebsiteEntry {
  value: string;
}

export interface SocialEntry {
  kind: SocialKind;
  /** Full URL or handle. */
  value: string;
}

export interface CustomField {
  label: string;
  value: string;
}

export interface PostalAddress {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export type ContactSource = 'scan' | 'manual' | 'import_csv' | 'import_device' | 'qr' | 'merge';

export type LeadRating = 'hot' | 'warm' | 'cold';

/** Sales pipeline stage. `lead_rating` (hot / warm / cold) is shown as the lead's priority. */
export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'interested'
  | 'qualified'
  | 'proposal_sent'
  | 'converted'
  | 'not_interested'
  | 'lost';

export interface Contact {
  id: string;
  prefix: string;
  firstName: string;
  lastName: string;
  fullName: string;
  jobTitle: string;
  department: string;
  company: string;
  phones: PhoneEntry[];
  emails: EmailEntry[];
  websites: WebsiteEntry[];
  socials: SocialEntry[];
  address: PostalAddress;
  customFields: CustomField[];
  notes: string;
  category: string;
  isFavorite: boolean;
  leadRating: LeadRating | null;
  source: ContactSource;
  metAt: string;
  metOn: ISODateString | null;
  avatarUri: string | null;
  rawOcrText: string;
  leadStatus: LeadStatus;
  /** Optional expected deal value, in `dealCurrency` (free text such as INR or USD). */
  dealValue: number | null;
  dealCurrency: string;
  statusChangedAt: ISODateString | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

/** A contact with the joined data needed for list rows. */
export interface ContactListItem extends Contact {
  tags: Tag[];
  thumbnailUri: string | null;
  /** Earliest pending follow-up, when the query computed it. */
  nextFollowUpAt?: ISODateString | null;
  /** Status of the latest follow-up record (null: none recorded, i.e. pending). */
  followUpStatus?: string | null;
  /** Next planned date of that latest follow-up (for "overdue"). */
  followUpNextAt?: string | null;
}

/** Lead pipeline fields are edited on their own, never through a contact draft. */
export type LeadFieldKey = 'leadStatus' | 'dealValue' | 'dealCurrency' | 'statusChangedAt';

/** Pipeline values for a contact that has not been worked yet. */
export const DEFAULT_LEAD_FIELDS: Pick<Contact, LeadFieldKey> = {
  leadStatus: 'new',
  dealValue: null,
  dealCurrency: '',
  statusChangedAt: null,
};

export type ContactDraft = Omit<Contact, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | LeadFieldKey>;

export interface Tag {
  id: string;
  name: string;
  color: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export type CardSide = 'front' | 'back';

export interface ContactCardImage {
  id: string;
  contactId: string;
  side: CardSide;
  /** File in the app's document directory. Null until downloaded on a new device. */
  localUri: string | null;
  /** Object path in the private `card-images` Supabase bucket once uploaded. */
  storagePath: string | null;
  width: number;
  height: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export type NoteKind = 'text' | 'voice' | 'meeting';

export interface ContactNote {
  id: string;
  contactId: string;
  kind: NoteKind;
  body: string;
  audioLocalUri: string | null;
  audioStoragePath: string | null;
  durationMs: number | null;
  transcript: string | null;
  /** Event or meeting the note was taken at, if any. */
  eventId: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export type InteractionType =
  | 'created'
  | 'scanned'
  | 'imported'
  | 'call'
  | 'email'
  | 'whatsapp'
  | 'message'
  | 'meeting'
  | 'note'
  | 'shared'
  | 'reminder_done'
  | 'event'
  | 'merged'
  | 'status_changed'
  | 'updated'
  | 'document';

export interface ContactInteraction {
  id: string;
  contactId: string;
  type: InteractionType;
  summary: string;
  occurredAt: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export type ReminderStatus = 'pending' | 'done';

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface FollowUpReminder {
  id: string;
  contactId: string | null;
  title: string;
  notes: string;
  dueAt: ISODateString;
  status: ReminderStatus;
  completedAt: ISODateString | null;
  /** When done, a recurring reminder schedules its next occurrence. */
  recurrence: Recurrence;
  /** Local notification identifier (device only, never synced). */
  notificationId: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export interface NetworkingEvent {
  id: string;
  name: string;
  /** Exhibition, trade show or conference the event belongs to. */
  exhibition: string;
  category: string;
  location: string;
  description: string;
  /** Private notes, never exported with leads. */
  notes: string;
  startsOn: ISODateString | null;
  endsOn: ISODateString | null;
  organizer: string;
  /** Local wall-clock times, `HH:MM` (24 h), or '' when unknown. */
  startTime: string;
  endTime: string;
  address: string;
  city: string;
  website: string;
  registrationUrl: string;
  contactPhone: string;
  contactEmail: string;
  /** Event poster kept on the device (uploaded to private storage when signed in). */
  posterLocalUri: string | null;
  posterPath: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export interface EventContact {
  id: string;
  eventId: string;
  contactId: string;
  notes: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

/* ------------------------------------------------------------------------ */
/* Message templates and documents                                          */
/* ------------------------------------------------------------------------ */

export type TemplateChannel = 'whatsapp' | 'email' | 'any';

export interface MessageTemplate {
  id: string;
  name: string;
  channel: TemplateChannel;
  /** Email subject; ignored for WhatsApp. */
  subject: string;
  /** Text with placeholders such as {first_name} or {my_name}. */
  body: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export interface DocumentItem {
  id: string;
  title: string;
  category: string;
  /** Company the document is about (free text), for grouping and suggestions. */
  company: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** File on this device; null until downloaded on a new device. */
  localUri: string | null;
  /** Object path in the private `documents` bucket once uploaded. */
  storagePath: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

/* ------------------------------------------------------------------------ */
/* Digital business cards                                                   */
/* ------------------------------------------------------------------------ */

export type CardKind = 'personal' | 'company' | 'freelance';

export const CARD_TEMPLATE_IDS = [
  'minimal',
  'split',
  'executive',
  'classic',
  'gradient',
  'tech',
  'premium',
  'minimalist',
  'studio',
] as const;

export type CardTemplateId = (typeof CARD_TEMPLATE_IDS)[number];

export type CardFont = 'sans' | 'serif' | 'mono';

export interface CardTheme {
  templateId: CardTemplateId;
  accentColor: string;
  font: CardFont;
  align: 'left' | 'center';
  dark: boolean;
}

export interface CardLink {
  label: string;
  url: string;
}

/** Every field a digital card can display. */
export interface CardFields {
  fullName: string;
  designation: string;
  company: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  address: string;
  linkedin: string;
  instagram: string;
  facebook: string;
  twitter: string;
  bio: string;
  links: CardLink[];
}

export type CardFieldKey = keyof CardFields | 'photo' | 'logo';

/** `true` means the field is shown on the public page and in shared vCards. */
export type CardVisibility = Record<CardFieldKey, boolean>;

export interface DigitalCard {
  id: string;
  kind: CardKind;
  label: string;
  /** Unguessable public identifier used in the QR URL. */
  slug: string;
  isActive: boolean;
  isPrimary: boolean;
  theme: CardTheme;
  fields: CardFields;
  visibility: CardVisibility;
  photoLocalUri: string | null;
  photoUrl: string | null;
  logoLocalUri: string | null;
  logoUrl: string | null;
  viewCount: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt: ISODateString | null;
}

export interface UserProfile {
  displayName: string;
  email: string | null;
  avatarUri: string | null;
}
