import type {
  CardFields,
  CardTheme,
  CardVisibility,
  Contact,
  ContactCardImage,
  ContactInteraction,
  ContactNote,
  DigitalCard,
  DocumentItem,
  MessageTemplate,
  EventContact,
  FollowUpReminder,
  NetworkingEvent,
  Tag,
} from '@/types/models';

import { parseJson } from './json';

/* Raw row shapes as stored in SQLite. */

export interface ContactRow {
  id: string;
  prefix: string;
  first_name: string;
  last_name: string;
  full_name: string;
  job_title: string;
  department: string;
  company: string;
  phones: string;
  emails: string;
  websites: string;
  socials: string;
  street: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  custom_fields: string;
  notes: string;
  category: string;
  is_favorite: number;
  lead_rating: string | null;
  source: string;
  met_at: string;
  met_on: string | null;
  avatar_uri: string | null;
  raw_ocr_text: string;
  lead_status?: string | null;
  deal_value?: number | null;
  deal_currency?: string | null;
  status_changed_at?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

const LEAD_STATUSES = new Set([
  'new',
  'contacted',
  'interested',
  'qualified',
  'proposal_sent',
  'converted',
  'not_interested',
  'lost',
]);

export function mapContact(r: ContactRow): Contact {
  return {
    id: r.id,
    prefix: r.prefix,
    firstName: r.first_name,
    lastName: r.last_name,
    fullName: r.full_name,
    jobTitle: r.job_title,
    department: r.department,
    company: r.company,
    phones: parseJson(r.phones, []),
    emails: parseJson(r.emails, []),
    websites: parseJson(r.websites, []),
    socials: parseJson(r.socials, []),
    address: {
      street: r.street,
      city: r.city,
      state: r.state,
      postalCode: r.postal_code,
      country: r.country,
    },
    customFields: parseJson(r.custom_fields, []),
    notes: r.notes,
    category: r.category,
    isFavorite: r.is_favorite === 1,
    leadRating: (r.lead_rating as Contact['leadRating']) ?? null,
    source: r.source as Contact['source'],
    metAt: r.met_at,
    metOn: r.met_on,
    avatarUri: r.avatar_uri,
    rawOcrText: r.raw_ocr_text,
    leadStatus: (LEAD_STATUSES.has(r.lead_status ?? '') ? r.lead_status : 'new') as Contact['leadStatus'],
    dealValue: typeof r.deal_value === 'number' && Number.isFinite(r.deal_value) ? r.deal_value : null,
    dealCurrency: r.deal_currency ?? '',
    statusChangedAt: r.status_changed_at ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

export interface TagRow {
  id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapTag = (r: TagRow): Tag => ({
  id: r.id,
  name: r.name,
  color: r.color,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface ImageRow {
  id: string;
  contact_id: string;
  side: string;
  local_uri: string | null;
  storage_path: string | null;
  width: number;
  height: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapImage = (r: ImageRow): ContactCardImage => ({
  id: r.id,
  contactId: r.contact_id,
  side: r.side === 'back' ? 'back' : 'front',
  localUri: r.local_uri,
  storagePath: r.storage_path,
  width: r.width,
  height: r.height,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface NoteRow {
  id: string;
  contact_id: string;
  kind: string;
  body: string;
  audio_local_uri: string | null;
  audio_storage_path: string | null;
  duration_ms: number | null;
  transcript: string | null;
  event_id?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapNote = (r: NoteRow): ContactNote => ({
  id: r.id,
  contactId: r.contact_id,
  kind: r.kind as ContactNote['kind'],
  body: r.body,
  audioLocalUri: r.audio_local_uri,
  audioStoragePath: r.audio_storage_path,
  durationMs: r.duration_ms,
  transcript: r.transcript,
  eventId: r.event_id ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface InteractionRow {
  id: string;
  contact_id: string;
  type: string;
  summary: string;
  occurred_at: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapInteraction = (r: InteractionRow): ContactInteraction => ({
  id: r.id,
  contactId: r.contact_id,
  type: r.type as ContactInteraction['type'],
  summary: r.summary,
  occurredAt: r.occurred_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface ReminderRow {
  id: string;
  contact_id: string | null;
  title: string;
  notes: string;
  due_at: string;
  status: string;
  completed_at: string | null;
  recurrence?: string | null;
  notification_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapReminder = (r: ReminderRow): FollowUpReminder => ({
  id: r.id,
  contactId: r.contact_id,
  title: r.title,
  notes: r.notes,
  dueAt: r.due_at,
  status: r.status === 'done' ? 'done' : 'pending',
  completedAt: r.completed_at,
  recurrence: r.recurrence === 'daily' || r.recurrence === 'weekly' || r.recurrence === 'monthly' ? r.recurrence : 'none',
  notificationId: r.notification_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface EventRow {
  id: string;
  name: string;
  exhibition?: string | null;
  category?: string | null;
  notes?: string | null;
  location: string;
  description: string;
  starts_on: string | null;
  ends_on: string | null;
  organizer?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  address?: string | null;
  city?: string | null;
  website?: string | null;
  registration_url?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  poster_local_uri?: string | null;
  poster_path?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapEvent = (r: EventRow): NetworkingEvent => ({
  id: r.id,
  name: r.name,
  exhibition: r.exhibition ?? '',
  category: r.category ?? '',
  location: r.location,
  description: r.description,
  notes: r.notes ?? '',
  startsOn: r.starts_on,
  endsOn: r.ends_on,
  organizer: r.organizer ?? '',
  startTime: r.start_time ?? '',
  endTime: r.end_time ?? '',
  address: r.address ?? '',
  city: r.city ?? '',
  website: r.website ?? '',
  registrationUrl: r.registration_url ?? '',
  contactPhone: r.contact_phone ?? '',
  contactEmail: r.contact_email ?? '',
  posterLocalUri: r.poster_local_uri ?? null,
  posterPath: r.poster_path ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface EventContactRow {
  id: string;
  event_id: string;
  contact_id: string;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapEventContact = (r: EventContactRow): EventContact => ({
  id: r.id,
  eventId: r.event_id,
  contactId: r.contact_id,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface CardRow {
  id: string;
  kind: string;
  label: string;
  slug: string;
  is_active: number;
  is_primary: number;
  theme: string;
  fields: string;
  visibility: string;
  photo_local_uri: string | null;
  photo_url: string | null;
  logo_local_uri: string | null;
  logo_url: string | null;
  view_count: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export function mapCard(r: CardRow, defaults: { theme: CardTheme; fields: CardFields; visibility: CardVisibility }): DigitalCard {
  return {
    id: r.id,
    kind: r.kind as DigitalCard['kind'],
    label: r.label,
    slug: r.slug,
    isActive: r.is_active === 1,
    isPrimary: r.is_primary === 1,
    theme: { ...defaults.theme, ...parseJson<Partial<CardTheme>>(r.theme, {}) },
    fields: { ...defaults.fields, ...parseJson<Partial<CardFields>>(r.fields, {}) },
    visibility: { ...defaults.visibility, ...parseJson<Partial<CardVisibility>>(r.visibility, {}) },
    photoLocalUri: r.photo_local_uri,
    photoUrl: r.photo_url,
    logoLocalUri: r.logo_local_uri,
    logoUrl: r.logo_url,
    viewCount: r.view_count,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

export interface TemplateRow {
  id: string;
  name: string;
  channel: string;
  subject: string;
  body: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapTemplate = (r: TemplateRow): MessageTemplate => ({
  id: r.id,
  name: r.name,
  channel: r.channel === 'whatsapp' || r.channel === 'email' ? r.channel : 'any',
  subject: r.subject,
  body: r.body,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface DocumentRow {
  id: string;
  title: string;
  category: string;
  company: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  local_uri: string | null;
  storage_path: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapDocument = (r: DocumentRow): DocumentItem => ({
  id: r.id,
  title: r.title,
  category: r.category,
  company: r.company,
  fileName: r.file_name,
  mimeType: r.mime_type,
  sizeBytes: r.size_bytes,
  localUri: r.local_uri,
  storagePath: r.storage_path,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});
