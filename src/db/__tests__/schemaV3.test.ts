import { TABLE_CONFIG, toRemote, type LocalRow } from '@/features/sync/tables';
import { createMigratedTestDatabase, createTestDatabase } from '@/test-utils/sqlite';

import { migrate } from '../migrate';
import { createEvent, getEvent, updateEvent } from '../repositories/events';
import { MIGRATIONS } from '../schema';
import type { Database } from '../types';

jest.mock('@/lib/ids', () => ({
  ...jest.requireActual('@/lib/ids'),
  uuid: () => (jest.requireActual('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

const base = { name: 'Sample Expo', location: 'Example Hall', description: '', startsOn: null, endsOn: null };

describe('schema v3: event details', () => {
  it('upgrades a v2 database without touching existing events', async () => {
    const old = createTestDatabase();
    await old.execAsync(MIGRATIONS[0]);
    await old.execAsync(MIGRATIONS[1]);
    await old.execAsync('PRAGMA user_version = 2');
    await old.runAsync(
      "INSERT INTO networking_events (id, name, location, created_at, updated_at) VALUES ('e1', 'Old Event', 'Hall 1', '2026-01-01', '2026-01-01')",
    );
    await migrate(old);
    const e = await getEvent('e1', old);
    expect(e).toMatchObject({ name: 'Old Event', location: 'Hall 1', organizer: '', startTime: '', registrationUrl: '', posterLocalUri: null });
    old.close();
  });

  describe('repository', () => {
    let db: Database & { close(): void };
    beforeEach(async () => {
      db = await createMigratedTestDatabase();
    });
    afterEach(() => db.close());

    it('stores the scanned details and keeps the poster until it is replaced or removed', async () => {
      const id = await createEvent(
        {
          ...base,
          organizer: 'Example Guild',
          startTime: '10:00',
          endTime: '18:00',
          address: '42 Sample Road',
          city: 'Pune',
          website: 'https://example.org',
          registrationUrl: 'https://forms.gle/Abc',
          contactPhone: '+91 90000 00000',
          contactEmail: 'events@example.org',
          posterLocalUri: 'file:///posters/a.jpg',
        },
        db,
      );
      expect(await getEvent(id, db)).toMatchObject({
        organizer: 'Example Guild',
        startTime: '10:00',
        endTime: '18:00',
        city: 'Pune',
        registrationUrl: 'https://forms.gle/Abc',
        posterLocalUri: 'file:///posters/a.jpg',
        posterPath: null,
      });

      // Simulate a completed upload, then an edit that leaves the poster alone.
      await db.runAsync("UPDATE networking_events SET poster_path = 'user_x/e/e.jpg' WHERE id = ?", [id]);
      await updateEvent(id, { ...base, name: 'Renamed' }, db);
      expect(await getEvent(id, db)).toMatchObject({ name: 'Renamed', posterLocalUri: 'file:///posters/a.jpg', posterPath: 'user_x/e/e.jpg' });

      // Replacing the poster clears the uploaded path so the new file is uploaded.
      await updateEvent(id, { ...base, posterLocalUri: 'file:///posters/b.jpg' }, db);
      expect(await getEvent(id, db)).toMatchObject({ posterLocalUri: 'file:///posters/b.jpg', posterPath: null });

      await updateEvent(id, { ...base, posterLocalUri: null }, db);
      expect(await getEvent(id, db)).toMatchObject({ posterLocalUri: null, posterPath: null });
    });

    it('drops malformed times instead of storing them', async () => {
      const id = await createEvent({ ...base, startTime: '25:00', endTime: '9am' }, db);
      expect(await getEvent(id, db)).toMatchObject({ startTime: '', endTime: '' });
    });
  });

  it('never uploads the device path of the poster', () => {
    const row = { id: 'e1', updated_at: 'x', name: 'E', poster_local_uri: 'file:///p.jpg', poster_path: null } as LocalRow;
    const remote = toRemote(TABLE_CONFIG.networking_events, row, 'user_abc');
    expect(remote).not.toHaveProperty('poster_local_uri');
    expect(remote).toMatchObject({ poster_path: null, user_id: 'user_abc' });
    expect(TABLE_CONFIG.networking_events.files[0]).toMatchObject({ bucket: 'card-images', store: 'path' });
  });
});
