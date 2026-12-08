import { emptyDraft } from '@/features/contacts/draft';
import { createMigratedTestDatabase } from '@/test-utils/sqlite';

import { createContact, deleteContact, getContact, listContacts, mergeContacts } from '../repositories/contacts';
import { ensureTag, setContactTags, tagsForContact } from '../repositories/tags';
import type { Database } from '../types';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

let db: Database & { close(): void };

beforeEach(async () => {
  db = await createMigratedTestDatabase();
});
afterEach(() => db.close());

const queued = async (table: string) =>
  (await db.getAllAsync<{ row_id: string }>('SELECT row_id FROM sync_queue WHERE table_name = ?', [table])).map((r) => r.row_id);

describe('contacts repository (SQLite)', () => {
  it('creates a contact, round-trips structured fields and queues it for sync', async () => {
    const c = await createContact(
      emptyDraft({
        fullName: 'José Álvarez',
        company: 'Café Norte',
        jobTitle: 'Head of Sales',
        phones: [{ kind: 'mobile', value: '+34 612 345 678' }],
        emails: [{ kind: 'work', value: 'jose@cafenorte.es' }],
        isFavorite: true,
      }),
      {},
      db,
    );

    const loaded = await getContact(c.id, db);
    expect(loaded).toMatchObject({
      fullName: 'José Álvarez',
      company: 'Café Norte',
      phones: [{ kind: 'mobile', value: '+34 612 345 678' }],
      emails: [{ kind: 'work', value: 'jose@cafenorte.es' }],
      isFavorite: true,
    });
    expect(await queued('contacts')).toEqual([c.id]);
  });

  it('searches offline across name, company, email and tags, ignoring accents and case', async () => {
    const jose = await createContact(emptyDraft({ fullName: 'José Álvarez', company: 'Café Norte' }), {}, db);
    const ana = await createContact(
      emptyDraft({ fullName: 'Ana Silva', company: 'Acme', emails: [{ kind: 'work', value: 'ana@acme.io' }] }),
      {},
      db,
    );
    const investor = await ensureTag('Investor', undefined, db);
    await setContactTags(ana.id, [investor.id], db);

    const ids = async (search: string) => (await listContacts({ search }, db)).map((c) => c.id);
    expect(await ids('jose')).toEqual([jose.id]);
    expect(await ids('CAFE norte')).toEqual([jose.id]);
    expect(await ids('acme.io')).toEqual([ana.id]);
    expect(await ids('invest')).toEqual([ana.id]);
    expect(await ids('silva acme')).toEqual([ana.id]);
    expect(await ids('nobody')).toEqual([]);
    expect((await listContacts({ tagId: investor.id }, db))[0].tags.map((t) => t.name)).toEqual(['Investor']);
  });

  it('reuses tags case-insensitively', async () => {
    const a = await ensureTag('Investor', undefined, db);
    const b = await ensureTag('  investor ', undefined, db);
    expect(b.id).toBe(a.id);
  });

  it('soft-deletes a contact with its children and queues every deletion', async () => {
    const c = await createContact(emptyDraft({ fullName: 'Ana Silva' }), {}, db);
    const tag = await ensureTag('Lead', undefined, db);
    await setContactTags(c.id, [tag.id], db);
    await db.runAsync('DELETE FROM sync_queue');

    await deleteContact(c.id, db);

    expect(await getContact(c.id, db)).toBeNull();
    expect(await listContacts({}, db)).toEqual([]);
    expect(await tagsForContact(c.id, db)).toEqual([]);
    expect(await queued('contacts')).toEqual([c.id]);
    expect(await queued('contact_tags')).toHaveLength(1);
    const raw = await db.getFirstAsync<{ deleted_at: string | null }>('SELECT deleted_at FROM contacts WHERE id = ?', [c.id]);
    expect(raw!.deleted_at).toEqual(expect.any(String)); // kept as a tombstone for sync
  });

  it('merges duplicates: re-points children, drops duplicate tag links and removes the secondary', async () => {
    const primary = await createContact(emptyDraft({ fullName: 'Ana Silva', company: 'Acme' }), {}, db);
    const secondary = await createContact(emptyDraft({ fullName: 'Ana S.', phones: [{ kind: 'mobile', value: '+1 555 0100' }] }), {}, db);
    const lead = await ensureTag('Lead', undefined, db);
    const vip = await ensureTag('VIP', undefined, db);
    await setContactTags(primary.id, [lead.id], db);
    await setContactTags(secondary.id, [lead.id, vip.id], db);

    await mergeContacts(
      primary.id,
      secondary.id,
      emptyDraft({ fullName: 'Ana Silva', company: 'Acme', phones: [{ kind: 'mobile', value: '+1 555 0100' }] }),
      db,
    );

    expect(await getContact(secondary.id, db)).toBeNull();
    const merged = await getContact(primary.id, db);
    expect(merged!.phones).toEqual([{ kind: 'mobile', value: '+1 555 0100' }]);
    expect((await tagsForContact(primary.id, db)).map((t) => t.name)).toEqual(['Lead', 'VIP']);
    expect((await listContacts({}, db)).map((c) => c.id)).toEqual([primary.id]);
  });
});
