import { mergeSharedLists } from '../merge';
import type { SharedContact } from '../types';

const card = (id: string, over: Partial<SharedContact> = {}): SharedContact => ({
  id,
  eventId: 'e1',
  userId: 'user_B',
  sourceContactId: null,
  fullName: id,
  company: '',
  jobTitle: '',
  department: '',
  phones: [],
  emails: [],
  websites: [],
  address: { street: '', city: '', state: '', postalCode: '', country: '' },
  leadStatus: 'new',
  cardImagePath: null,
  cardImageLocalUri: null,
  scannedAt: '2027-01-20T10:00:00.000Z',
  updatedAt: '2027-01-20T10:00:00.000Z',
  deletedAt: null,
  ...over,
});

describe('mergeSharedLists', () => {
  it('lists server cards and offline scans once each, newest first', () => {
    const server = [card('s1', { userId: 'user_A', scannedAt: '2027-01-20T09:00:00Z' }), card('mine', { userId: 'user_B' })];
    const local = [
      card('mine', { userId: 'user_B', cardImageLocalUri: 'file:///mine.jpg' }),
      card('offline', { userId: null, scannedAt: '2027-01-20T11:00:00Z' }),
    ];
    const out = mergeSharedLists(server, local, new Set(['offline']), 'user_B');
    expect(out.map((i) => i.contact.id)).toEqual(['offline', 'mine', 's1']);
    expect(out.find((i) => i.contact.id === 'offline')).toMatchObject({ pending: true, mine: true });
    expect(out.find((i) => i.contact.id === 'mine')).toMatchObject({ pending: false, mine: true });
    expect(out.find((i) => i.contact.id === 'mine')!.contact.cardImageLocalUri).toBe('file:///mine.jpg');
    expect(out.find((i) => i.contact.id === 's1')).toMatchObject({ mine: false });
  });

  it('shows a local edit that has not uploaded yet, and hides a pending withdrawal', () => {
    const server = [card('a', { fullName: 'Old', cardImagePath: 'user_B/a/a.jpg' }), card('b')];
    const local = [card('a', { fullName: 'New' }), card('b', { deletedAt: '2027-01-20T12:00:00Z' })];
    const out = mergeSharedLists(server, local, new Set(['a', 'b']), 'user_B');
    expect(out).toHaveLength(1);
    expect(out[0].contact).toMatchObject({ fullName: 'New', cardImagePath: 'user_B/a/a.jpg' });
  });

  it('drops cards the server marks as removed', () => {
    expect(mergeSharedLists([card('x', { deletedAt: '2027-01-21T00:00:00Z' })], [], new Set(), 'user_A')).toEqual([]);
  });
});
