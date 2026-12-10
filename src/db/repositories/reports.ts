import type { InteractionType, LeadStatus } from '@/types/models';

import { getDatabase } from '../client';
import type { Database } from '../types';

/** Raw counts for the reports screen, all from the local database (works offline). */
export interface ReportData {
  totalContacts: number;
  addedInPeriod: number;
  bySource: { source: string; count: number }[];
  byStatus: { status: LeadStatus; count: number }[];
  /** Deal values for leads that are still open, per currency. */
  openDeals: { currency: string; total: number; count: number }[];
  /** Deal values for converted leads, per currency. */
  wonDeals: { currency: string; total: number; count: number }[];
  followUps: { pending: number; overdue: number; doneInPeriod: number };
  activityInPeriod: { type: InteractionType; count: number }[];
  topEvents: { id: string; name: string; leads: number; converted: number }[];
  topCompanies: { company: string; count: number }[];
}

const OPEN = `('new','contacted','interested','qualified','proposal_sent')`;

export async function reportData(since: string, now: string = new Date().toISOString(), db: Database = getDatabase()): Promise<ReportData> {
  const one = async (sql: string, params: (string | number)[] = []) =>
    (await db.getFirstAsync<{ n: number | null }>(sql, params))?.n ?? 0;

  const totalContacts = await one('SELECT COUNT(*) AS n FROM contacts WHERE deleted_at IS NULL');
  const addedInPeriod = await one('SELECT COUNT(*) AS n FROM contacts WHERE deleted_at IS NULL AND created_at >= ?', [since]);
  const bySource = await db.getAllAsync<{ source: string; count: number }>(
    'SELECT source, COUNT(*) AS count FROM contacts WHERE deleted_at IS NULL AND created_at >= ? GROUP BY source ORDER BY count DESC',
    [since],
  );
  const byStatus = await db.getAllAsync<{ status: LeadStatus; count: number }>(
    'SELECT lead_status AS status, COUNT(*) AS count FROM contacts WHERE deleted_at IS NULL GROUP BY lead_status',
  );
  const deals = (where: string) =>
    db.getAllAsync<{ currency: string; total: number; count: number }>(
      `SELECT UPPER(deal_currency) AS currency, SUM(deal_value) AS total, COUNT(*) AS count FROM contacts
       WHERE deleted_at IS NULL AND deal_value IS NOT NULL AND ${where}
       GROUP BY UPPER(deal_currency) ORDER BY total DESC`,
    );
  const openDeals = await deals(`lead_status IN ${OPEN}`);
  const wonDeals = await deals(`lead_status = 'converted'`);
  const pending = await one(
    `SELECT COUNT(*) AS n FROM follow_up_reminders WHERE deleted_at IS NULL AND status = 'pending'`,
  );
  const overdue = await one(
    `SELECT COUNT(*) AS n FROM follow_up_reminders WHERE deleted_at IS NULL AND status = 'pending' AND due_at < ?`,
    [now],
  );
  const doneInPeriod = await one(
    `SELECT COUNT(*) AS n FROM follow_up_reminders WHERE deleted_at IS NULL AND status = 'done' AND completed_at >= ?`,
    [since],
  );
  const activityInPeriod = await db.getAllAsync<{ type: InteractionType; count: number }>(
    `SELECT i.type, COUNT(*) AS count FROM contact_interactions i JOIN contacts c ON c.id = i.contact_id AND c.deleted_at IS NULL
     WHERE i.deleted_at IS NULL AND i.occurred_at >= ? AND i.type IN ('call','email','whatsapp','message','meeting','note','document')
     GROUP BY i.type ORDER BY count DESC`,
    [since],
  );
  const topEvents = await db.getAllAsync<{ id: string; name: string; leads: number; converted: number }>(
    `SELECT e.id, e.name, COUNT(c.id) AS leads, SUM(CASE WHEN c.lead_status = 'converted' THEN 1 ELSE 0 END) AS converted
     FROM networking_events e
     JOIN event_contacts ec ON ec.event_id = e.id AND ec.deleted_at IS NULL
     JOIN contacts c ON c.id = ec.contact_id AND c.deleted_at IS NULL
     WHERE e.deleted_at IS NULL
     GROUP BY e.id ORDER BY leads DESC, e.name LIMIT 5`,
  );
  const topCompanies = await db.getAllAsync<{ company: string; count: number }>(
    `SELECT company, COUNT(*) AS count FROM contacts WHERE deleted_at IS NULL AND company <> ''
     GROUP BY company COLLATE NOCASE ORDER BY count DESC, company LIMIT 5`,
  );
  return {
    totalContacts,
    addedInPeriod,
    bySource,
    byStatus,
    openDeals,
    wonDeals,
    followUps: { pending, overdue, doneInPeriod },
    activityInPeriod,
    topEvents,
    topCompanies,
  };
}
