import { nowIso } from '@/lib/dates';
import { uuid } from '@/lib/ids';
import type { FollowUpReminder } from '@/types/models';

import { getDatabase } from '../client';
import { emitChange } from '../events';
import { mapReminder, type ReminderRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow } from '../mutations';
import type { BindValue, Database } from '../types';

export interface ReminderWithContact extends FollowUpReminder {
  contactName: string | null;
  contactCompany: string | null;
}

export interface ReminderQuery {
  status?: 'pending' | 'done';
  contactId?: string;
  limit?: number;
}

export async function listReminders(q: ReminderQuery = {}, db: Database = getDatabase()): Promise<ReminderWithContact[]> {
  const where = ['r.deleted_at IS NULL'];
  const params: BindValue[] = [];
  if (q.status) {
    where.push('r.status = ?');
    params.push(q.status);
  }
  if (q.contactId) {
    where.push('r.contact_id = ?');
    params.push(q.contactId);
  }
  const rows = await db.getAllAsync<ReminderRow & { contact_name: string | null; contact_company: string | null }>(
    `SELECT r.*, c.full_name AS contact_name, c.company AS contact_company
     FROM follow_up_reminders r LEFT JOIN contacts c ON c.id = r.contact_id AND c.deleted_at IS NULL
     WHERE ${where.join(' AND ')}
     ORDER BY ${q.status === 'done' ? 'r.completed_at DESC' : 'r.due_at ASC'}
     ${q.limit ? `LIMIT ${Math.floor(q.limit)}` : ''}`,
    params,
  );
  return rows.map((r) => ({ ...mapReminder(r), contactName: r.contact_name, contactCompany: r.contact_company }));
}

export async function getReminder(id: string, db: Database = getDatabase()): Promise<FollowUpReminder | null> {
  const row = await db.getFirstAsync<ReminderRow>('SELECT * FROM follow_up_reminders WHERE id = ?', [id]);
  return row ? mapReminder(row) : null;
}

export async function countPendingReminders(db: Database = getDatabase()): Promise<{ total: number; dueToday: number; overdue: number }> {
  const now = new Date();
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
  const r = await db.getFirstAsync<{ total: number; due_today: number; overdue: number }>(
    `SELECT COUNT(*) AS total,
       SUM(CASE WHEN due_at < ? THEN 1 ELSE 0 END) AS due_today,
       SUM(CASE WHEN due_at < ? THEN 1 ELSE 0 END) AS overdue
     FROM follow_up_reminders WHERE deleted_at IS NULL AND status = 'pending'`,
    [endOfDay, now.toISOString()],
  );
  return { total: r?.total ?? 0, dueToday: r?.due_today ?? 0, overdue: r?.overdue ?? 0 };
}

export async function createReminder(
  input: { contactId: string | null; title: string; notes?: string; dueAt: string },
  db: Database = getDatabase(),
): Promise<string> {
  const id = uuid();
  await insertRow(
    'follow_up_reminders',
    {
      id,
      contact_id: input.contactId,
      title: input.title.trim(),
      notes: (input.notes ?? '').trim(),
      due_at: input.dueAt,
      status: 'pending',
      completed_at: null,
      notification_id: null,
    },
    db,
  );
  return id;
}

export async function updateReminder(
  id: string,
  patch: Partial<Pick<FollowUpReminder, 'title' | 'notes' | 'dueAt' | 'status' | 'completedAt'>>,
  db: Database = getDatabase(),
) {
  await updateRow(
    'follow_up_reminders',
    id,
    {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes.trim() } : {}),
      ...(patch.dueAt !== undefined ? { due_at: patch.dueAt } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.completedAt !== undefined ? { completed_at: patch.completedAt } : {}),
    },
    db,
  );
}

export const completeReminder = (id: string, db?: Database) =>
  updateReminder(id, { status: 'done', completedAt: nowIso() }, db);

export const reopenReminder = (id: string, db?: Database) => updateReminder(id, { status: 'pending', completedAt: null }, db);

export async function deleteReminder(id: string, db: Database = getDatabase()) {
  await softDeleteWhere('follow_up_reminders', 'id = ?', [id], db);
}

/** Device-only: remembers the scheduled local notification id. */
export async function setReminderNotificationId(id: string, notificationId: string | null, db: Database = getDatabase()) {
  await db.runAsync('UPDATE follow_up_reminders SET notification_id = ? WHERE id = ?', [notificationId, id]);
  emitChange('follow_up_reminders');
}

/** Pending reminders whose local notification must exist on this device. */
export async function pendingFutureReminders(db: Database = getDatabase()): Promise<FollowUpReminder[]> {
  const rows = await db.getAllAsync<ReminderRow>(
    `SELECT * FROM follow_up_reminders WHERE deleted_at IS NULL AND status = 'pending' AND due_at > ?`,
    [nowIso()],
  );
  return rows.map(mapReminder);
}
