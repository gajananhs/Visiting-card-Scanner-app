import { nowIso } from '@/lib/dates';
import { uuid } from '@/lib/ids';
import { normalizeForMatch } from '@/lib/strings';
import type { Contact, ContactDraft, ContactListItem, LeadRating, LeadStatus, Tag } from '@/types/models';

import { normalizeDraft } from '@/features/contacts/draft';
import { LEAD_STATUS_LABELS, PIPELINE_RANK } from '@/features/leads/status';

import { getDatabase } from '../client';
import { emitChange } from '../events';
import { toJson } from '../json';
import { mapContact, mapTag, type ContactRow, type TagRow } from '../mappers';
import { insertRow, softDeleteById, softDeleteWhere, updateRow, type Row } from '../mutations';
import type { BindValue, Database } from '../types';

export type ContactSort = 'name' | 'recent' | 'company';

export interface ContactQuery {
  search?: string;
  favoritesOnly?: boolean;
  tagId?: string | null;
  eventId?: string | null;
  sort?: ContactSort;
  limit?: number;
  createdAfter?: string;
  createdBefore?: string;
  /** Any of these pipeline statuses. */
  statuses?: LeadStatus[];
  /** Priority (lead rating); `none` = not rated. */
  priority?: LeadRating | 'none' | null;
  /** Exact company name, case-insensitive. */
  company?: string | null;
  /**
   * Follow-up filter on the earliest pending reminder:
   * `overdue` (before now), `due` (before `followUpBefore`), `none` (no pending reminder).
   */
  followUp?: 'overdue' | 'due' | 'none' | null;
  followUpBefore?: string;
  /** Any of these current follow-up statuses (`pending` includes contacts without any follow-up). */
  followUpStatuses?: string[];
}

/** Normalised text used for offline full-text-ish search (LIKE on tokens). */
export function buildSearchText(d: ContactDraft): string {
  return normalizeForMatch(
    [
      d.prefix,
      d.fullName,
      d.firstName,
      d.lastName,
      d.jobTitle,
      d.department,
      d.company,
      d.address.city,
      d.address.state,
      d.metAt,
      d.category,
      ...d.emails.map((e) => e.value),
      ...d.phones.map((p) => `${p.value} ${p.value.replace(/\D/g, '')} ${p.e164 ?? ''}`),
      ...d.websites.map((w) => w.value),
      ...d.customFields.map((f) => f.value),
    ].join(' '),
  );
}

export function contactToRow(draft: ContactDraft): Row {
  const d = normalizeDraft(draft);
  return {
    prefix: d.prefix,
    first_name: d.firstName,
    last_name: d.lastName,
    full_name: d.fullName,
    job_title: d.jobTitle,
    department: d.department,
    company: d.company,
    phones: toJson(d.phones),
    emails: toJson(d.emails),
    websites: toJson(d.websites),
    socials: toJson(d.socials),
    street: d.address.street,
    city: d.address.city,
    state: d.address.state,
    postal_code: d.address.postalCode,
    country: d.address.country,
    custom_fields: toJson(d.customFields),
    notes: d.notes,
    category: d.category,
    is_favorite: d.isFavorite ? 1 : 0,
    lead_rating: d.leadRating,
    source: d.source,
    met_at: d.metAt,
    met_on: d.metOn,
    avatar_uri: d.avatarUri,
    raw_ocr_text: d.rawOcrText,
    search_text: buildSearchText(d),
  };
}

/** Earliest pending follow-up for contact `c` (derived, never stored). */
const NEXT_FOLLOW_UP = `(SELECT MIN(r.due_at) FROM follow_up_reminders r
  WHERE r.contact_id = c.id AND r.deleted_at IS NULL AND r.status = 'pending')`;

/** Status of the latest follow-up record (by when it happened), or null when there is none. */
const FOLLOW_UP_STATUS = `(SELECT f.status FROM contact_follow_ups f
  WHERE f.contact_id = c.id AND f.deleted_at IS NULL
  ORDER BY julianday(f.followed_up_at) DESC, julianday(f.created_at) DESC, f.id DESC LIMIT 1)`;

/** Next planned date of the latest follow-up record. */
const FOLLOW_UP_NEXT = `(SELECT f.next_follow_up_at FROM contact_follow_ups f
  WHERE f.contact_id = c.id AND f.deleted_at IS NULL
  ORDER BY julianday(f.followed_up_at) DESC, julianday(f.created_at) DESC, f.id DESC LIMIT 1)`;

const ORDER: Record<ContactSort, string> = {
  name: `CASE WHEN c.full_name = '' THEN c.company ELSE c.full_name END COLLATE NOCASE ASC`,
  recent: 'c.created_at DESC',
  company: `CASE WHEN c.company = '' THEN 1 ELSE 0 END, c.company COLLATE NOCASE ASC, c.full_name COLLATE NOCASE ASC`,
};

export async function listContacts(q: ContactQuery = {}, db: Database = getDatabase()): Promise<ContactListItem[]> {
  const where: string[] = ['c.deleted_at IS NULL'];
  const params: BindValue[] = [];

  const tokens = normalizeForMatch(q.search).split(' ').filter(Boolean);
  for (const token of tokens) {
    where.push(
      `(c.search_text LIKE ? OR EXISTS (SELECT 1 FROM contact_tags ct JOIN tags t ON t.id = ct.tag_id
         WHERE ct.contact_id = c.id AND ct.deleted_at IS NULL AND t.deleted_at IS NULL AND lower(t.name) LIKE ?))`,
    );
    params.push(`%${token}%`, `%${token}%`);
  }
  if (q.favoritesOnly) where.push('c.is_favorite = 1');
  if (q.tagId) {
    where.push('EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id = ? AND ct.deleted_at IS NULL)');
    params.push(q.tagId);
  }
  if (q.eventId) {
    where.push(
      'EXISTS (SELECT 1 FROM event_contacts ec WHERE ec.contact_id = c.id AND ec.event_id = ? AND ec.deleted_at IS NULL)',
    );
    params.push(q.eventId);
  }
  if (q.createdAfter) {
    where.push('c.created_at >= ?');
    params.push(q.createdAfter);
  }
  if (q.createdBefore) {
    where.push('c.created_at < ?');
    params.push(q.createdBefore);
  }
  if (q.statuses?.length) {
    where.push(`c.lead_status IN (${q.statuses.map(() => '?').join(',')})`);
    params.push(...q.statuses);
  }
  if (q.priority === 'none') where.push('c.lead_rating IS NULL');
  else if (q.priority) {
    where.push('c.lead_rating = ?');
    params.push(q.priority);
  }
  if (q.company) {
    where.push('c.company = ? COLLATE NOCASE');
    params.push(q.company.trim());
  }
  if (q.followUp === 'none') where.push(`${NEXT_FOLLOW_UP} IS NULL`);
  else if (q.followUp === 'overdue') {
    where.push(`${NEXT_FOLLOW_UP} < ?`);
    params.push(nowIso());
  } else if (q.followUp === 'due') {
    where.push(`${NEXT_FOLLOW_UP} < ?`);
    params.push(q.followUpBefore ?? nowIso());
  }

  if (q.followUpStatuses?.length) {
    const wantsPending = q.followUpStatuses.includes('pending');
    const others = q.followUpStatuses.filter((s) => s !== 'pending');
    const parts: string[] = [];
    if (others.length) {
      parts.push(`${FOLLOW_UP_STATUS} IN (${others.map(() => '?').join(',')})`);
      params.push(...others);
    }
    if (wantsPending) parts.push(`COALESCE(${FOLLOW_UP_STATUS}, 'pending') = 'pending'`);
    where.push(`(${parts.join(' OR ')})`);
  }

  const rows = await db.getAllAsync<
    ContactRow & { thumbnail_uri: string | null; next_follow_up_at: string | null; follow_up_status: string | null; follow_up_next: string | null }
  >(
    `SELECT c.*,
       (SELECT i.local_uri FROM contact_card_images i
         WHERE i.contact_id = c.id AND i.deleted_at IS NULL AND i.local_uri IS NOT NULL
         ORDER BY CASE i.side WHEN 'front' THEN 0 ELSE 1 END LIMIT 1) AS thumbnail_uri,
       ${NEXT_FOLLOW_UP} AS next_follow_up_at,
       ${FOLLOW_UP_STATUS} AS follow_up_status,
       ${FOLLOW_UP_NEXT} AS follow_up_next
     FROM contacts c
     WHERE ${where.join(' AND ')}
     ORDER BY ${ORDER[q.sort ?? 'name']}
     ${q.limit ? `LIMIT ${Math.max(1, Math.floor(q.limit))}` : ''}`,
    params,
  );

  const tagsByContact = await tagsForContacts(
    rows.map((r) => r.id),
    db,
  );
  return rows.map((r) => ({
    ...mapContact(r),
    tags: tagsByContact.get(r.id) ?? [],
    thumbnailUri: r.thumbnail_uri,
    nextFollowUpAt: r.next_follow_up_at,
    followUpStatus: r.follow_up_status,
    followUpNextAt: r.follow_up_next,
  }));
}

async function tagsForContacts(ids: string[], db: Database): Promise<Map<string, Tag[]>> {
  const map = new Map<string, Tag[]>();
  if (ids.length === 0) return map;
  // Chunk to stay below SQLite's bound-parameter limit.
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    const rows = await db.getAllAsync<TagRow & { contact_id: string }>(
      `SELECT t.*, ct.contact_id FROM contact_tags ct JOIN tags t ON t.id = ct.tag_id
       WHERE ct.deleted_at IS NULL AND t.deleted_at IS NULL AND ct.contact_id IN (${chunk.map(() => '?').join(',')})
       ORDER BY t.name COLLATE NOCASE`,
      chunk,
    );
    for (const r of rows) {
      const list = map.get(r.contact_id) ?? [];
      list.push(mapTag(r));
      map.set(r.contact_id, list);
    }
  }
  return map;
}

export async function getContact(id: string, db: Database = getDatabase()): Promise<Contact | null> {
  const row = await db.getFirstAsync<ContactRow>('SELECT * FROM contacts WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? mapContact(row) : null;
}

export async function createContact(
  draft: ContactDraft,
  opts: { id?: string } = {},
  db: Database = getDatabase(),
): Promise<Contact> {
  const id = opts.id ?? uuid();
  await insertRow('contacts', { id, ...contactToRow(draft) }, db);
  const created = await getContact(id, db);
  if (!created) throw new Error('Failed to create contact');
  return created;
}

export async function updateContact(id: string, draft: ContactDraft, db: Database = getDatabase()): Promise<void> {
  await updateRow('contacts', id, contactToRow(draft), db);
}

export async function setFavorite(id: string, isFavorite: boolean, db: Database = getDatabase()) {
  await updateRow('contacts', id, { is_favorite: isFavorite ? 1 : 0 }, db);
}

export async function setLeadRating(id: string, rating: Contact['leadRating'], db: Database = getDatabase()) {
  await updateRow('contacts', id, { lead_rating: rating }, db);
}

/**
 * Sets the pipeline status and logs the change on the timeline. A no-op
 * (returns false) when the status is unchanged.
 */
export async function setLeadStatus(
  id: string,
  status: LeadStatus,
  db: Database = getDatabase(),
  summary?: string,
): Promise<boolean> {
  let changed = false;
  await db.withTransactionAsync(async () => {
    changed = await writeLeadStatus(id, status, db, summary);
  });
  return changed;
}

/** Same as setLeadStatus but without its own transaction, for callers that already hold one (import). */
export async function writeLeadStatus(
  id: string,
  status: LeadStatus,
  db: Database = getDatabase(),
  summary?: string,
): Promise<boolean> {
  const row = await db.getFirstAsync<{ lead_status: string }>('SELECT lead_status FROM contacts WHERE id = ?', [id]);
  if (!row || row.lead_status === status) return false;
  const at = nowIso();
  await updateRow('contacts', id, { lead_status: status, status_changed_at: at }, db);
  await insertRow(
    'contact_interactions',
    { id: uuid(), contact_id: id, type: 'status_changed', summary: summary ?? `Status changed to ${LEAD_STATUS_LABELS[status]}`, occurred_at: at },
    db,
  );
  return true;
}

/** Expected deal value; `null` clears it. Negative or non-finite values are rejected. */
export async function setDealValue(id: string, value: number | null, currency: string, db: Database = getDatabase()) {
  if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error('Enter a positive amount.');
  await updateRow('contacts', id, { deal_value: value, deal_currency: currency.trim().toUpperCase().slice(0, 8) }, db);
}

/** Distinct company names, for the company filter. */
export async function listCompanies(db: Database = getDatabase()): Promise<{ company: string; count: number }[]> {
  return db.getAllAsync<{ company: string; count: number }>(
    `SELECT company, COUNT(*) AS count FROM contacts
     WHERE deleted_at IS NULL AND company <> '' GROUP BY company COLLATE NOCASE ORDER BY count DESC, company COLLATE NOCASE`,
  );
}

/** Soft-deletes the contact and everything that hangs off it. */
export async function deleteContact(id: string, db: Database = getDatabase()): Promise<void> {
  await db.withTransactionAsync(async () => {
    await softDeleteWhere('contacts', 'id = ?', [id], db);
    for (const table of [
      'contact_tags',
      'contact_card_images',
      'contact_notes',
      'contact_interactions',
      'follow_up_reminders',
      'contact_follow_ups',
      'event_contacts',
      'document_links',
    ] as const) {
      await softDeleteWhere(table, 'contact_id = ?', [id], db);
    }
  });
}

export async function countContacts(db: Database = getDatabase()): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM contacts WHERE deleted_at IS NULL');
  return r?.n ?? 0;
}

export async function countContactsSince(iso: string, db: Database = getDatabase()): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM contacts WHERE deleted_at IS NULL AND created_at >= ?',
    [iso],
  );
  return r?.n ?? 0;
}

/** All live contacts, used for duplicate detection and exports. */
export async function allContacts(db: Database = getDatabase()): Promise<Contact[]> {
  const rows = await db.getAllAsync<ContactRow>('SELECT * FROM contacts WHERE deleted_at IS NULL');
  return rows.map(mapContact);
}

/**
 * Folds `secondaryId` into `primaryId`: the primary receives the merged draft,
 * child records are re-pointed, and the secondary is soft-deleted.
 */
export async function mergeContacts(
  primaryId: string,
  secondaryId: string,
  merged: ContactDraft,
  db: Database = getDatabase(),
): Promise<void> {
  const [p, s] = await Promise.all([getContact(primaryId, db), getContact(secondaryId, db)]);
  await db.withTransactionAsync(async () => {
    await updateRow('contacts', primaryId, { ...contactToRow(merged), ...mergedLeadFields(p, s) }, db);
    for (const table of [
      'contact_card_images',
      'contact_notes',
      'contact_interactions',
      'follow_up_reminders',
      'contact_follow_ups',
      'event_contacts',
      'contact_tags',
      'document_links',
    ] as const) {
      const ids = await db.getAllAsync<{ id: string }>(
        `SELECT id FROM ${table} WHERE contact_id = ? AND deleted_at IS NULL`,
        [secondaryId],
      );
      for (const { id } of ids) {
        await updateRow(table, id, { contact_id: primaryId }, db);
      }
    }
    // Remove duplicate tag links / event links created by the re-pointing.
    for (const [table, col] of [
      ['contact_tags', 'tag_id'],
      ['event_contacts', 'event_id'],
      ['document_links', 'document_id'],
    ] as const) {
      const dupes = await db.getAllAsync<{ id: string }>(
        `SELECT id FROM ${table} t WHERE t.contact_id = ? AND t.deleted_at IS NULL AND EXISTS (
           SELECT 1 FROM ${table} o WHERE o.contact_id = t.contact_id AND o.${col} = t.${col}
             AND o.deleted_at IS NULL
             -- keep the oldest link; ties (same millisecond) are broken by id so exactly one survives
             AND (o.created_at < t.created_at OR (o.created_at = t.created_at AND o.id < t.id)))`,
        [primaryId],
      );
      for (const { id } of dupes) {
        await softDeleteById(table, id, db);
      }
    }
    await softDeleteWhere('contacts', 'id = ?', [secondaryId], db);
  });
  emitChange('contacts', 'contact_tags', 'event_contacts', 'document_links', 'contact_follow_ups');
}


/**
 * Lead fields after a merge: the further-along status wins (ties keep the
 * primary), and a missing deal value is filled from the duplicate.
 */
export function mergedLeadFields(primary: Contact | null, secondary: Contact | null): Row {
  if (!primary) return {};
  const useSecondaryStatus = !!secondary && PIPELINE_RANK[secondary.leadStatus] > PIPELINE_RANK[primary.leadStatus];
  const takeDeal = primary.dealValue === null && secondary?.dealValue != null;
  return {
    lead_status: useSecondaryStatus ? secondary!.leadStatus : primary.leadStatus,
    status_changed_at: useSecondaryStatus ? secondary!.statusChangedAt : primary.statusChangedAt,
    deal_value: takeDeal ? secondary!.dealValue : primary.dealValue,
    deal_currency: takeDeal ? secondary!.dealCurrency : primary.dealCurrency,
  };
}
