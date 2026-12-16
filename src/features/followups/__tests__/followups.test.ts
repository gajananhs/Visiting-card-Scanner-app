import { describeActivity, mapOverview } from '@/features/events/shared/api';
import { activityVisual } from '@/features/events/shared/activityVisual';
import { eventPhase, homeEvents } from '@/features/events/shared/eventPhase';
import type { EventActivity, EventOverview } from '@/features/events/shared/types';

import { compareRecords, currentFrom, mergeRecords, sortRecords, statusBefore } from '../history';
import { followUpTotals, percent } from '../stats';
import {
  FOLLOW_UP_STATUSES,
  followUpStatusMeta,
  isOverdue,
  rememberServerStatuses,
  selectableStatuses,
  suggestedLeadStatus,
} from '../status';
import type { FollowUpRecord } from '../types';

jest.mock('lucide-react-native', () => new Proxy({}, { get: (_t, name) => `icon:${String(name)}` }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/supabase/client', () => ({ supabase: null }));
jest.mock('@/stores/authStore', () => ({
  getCurrentUserId: () => null,
  useAuthStore: { getState: () => ({ user: null }) },
}));

const rec = (over: Partial<FollowUpRecord>): FollowUpRecord => ({
  id: 'r',
  subjectId: 's1',
  eventId: 'e1',
  userId: 'user_A',
  actorName: 'Asha',
  status: 'discussing',
  previousStatus: 'pending',
  notes: '',
  followedUpAt: '2027-01-20T10:00:00.000Z',
  nextFollowUpAt: null,
  recordedAt: '2027-01-20T10:00:01.000Z',
  createdAt: '2027-01-20T10:00:00.000Z',
  ...over,
});

describe('follow-up statuses', () => {
  it('has the seven statuses with labels and badge tones', () => {
    expect(FOLLOW_UP_STATUSES).toHaveLength(7);
    expect(selectableStatuses().map((s) => s.label)).toEqual([
      'Pending',
      'Still discussing',
      'Converted to lead',
      'Converted to customer',
      'Not interested',
      'Wrong contact',
      'Follow-up required',
    ]);
    expect(followUpStatusMeta('customer').tone).toBe('success');
    expect(followUpStatusMeta('not_interested').tone).toBe('danger');
    expect(followUpStatusMeta(null).key).toBe('pending');
  });

  it('shows statuses added on the server later with their label', () => {
    expect(followUpStatusMeta('meeting_booked').label).toBe('Meeting booked');
    rememberServerStatuses([
      {
        key: 'meeting_booked',
        label: 'Meeting scheduled',
        category: 'active',
        isConversion: false,
      },
    ]);
    expect(followUpStatusMeta('meeting_booked')).toMatchObject({
      label: 'Meeting scheduled',
      tone: 'neutral',
      category: 'active',
    });
  });

  it('only suggests moving the lead pipeline forward', () => {
    expect(suggestedLeadStatus('lead', 'contacted')).toBe('qualified');
    expect(suggestedLeadStatus('customer', 'proposal_sent')).toBe('converted');
    expect(suggestedLeadStatus('discussing', 'qualified')).toBeNull(); // would move backwards
    expect(suggestedLeadStatus('pending', 'new')).toBeNull();
    expect(suggestedLeadStatus('wrong_contact', 'new')).toBeNull();
    expect(suggestedLeadStatus('unknown_status', 'new')).toBeNull();
  });

  it('is overdue only when the next date passed and the contact is still being worked', () => {
    const now = Date.parse('2027-02-01T00:00:00Z');
    expect(isOverdue({ status: 'discussing', nextFollowUpAt: '2027-01-31T00:00:00Z' }, now)).toBe(true);
    expect(isOverdue({ status: 'discussing', nextFollowUpAt: '2027-02-02T00:00:00Z' }, now)).toBe(false);
    expect(isOverdue({ status: 'not_interested', nextFollowUpAt: '2027-01-31T00:00:00Z' }, now)).toBe(false);
    expect(isOverdue({ status: 'discussing', nextFollowUpAt: null }, now)).toBe(false);
  });
});

describe('follow-up history', () => {
  it('orders by the date of the follow-up, then by when the server stored it; local ones last among equals', () => {
    const a = rec({ id: 'a', followedUpAt: '2027-01-20T10:00:00Z' });
    const b = rec({ id: 'b', followedUpAt: '2027-01-22T10:00:00Z' });
    const c = rec({
      id: 'c',
      followedUpAt: '2027-01-22T10:00:00Z',
      recordedAt: '2027-01-22T10:00:05Z',
    });
    const local = rec({
      id: 'd',
      followedUpAt: '2027-01-22T10:00:00Z',
      recordedAt: null,
    });
    expect(sortRecords([a, b, c, local]).map((r) => r.id)).toEqual(['d', 'c', 'b', 'a']);
    expect(compareRecords(a, a)).toBe(0);
  });

  it('current status is the latest record, pending when there is none', () => {
    expect(currentFrom([]).status).toBe('pending');
    const cur = currentFrom([
      rec({
        id: 'a',
        status: 'discussing',
        followedUpAt: '2027-01-20T10:00:00Z',
      }),
      rec({
        id: 'b',
        status: 'lead',
        followedUpAt: '2027-01-22T10:00:00Z',
        actorName: 'Bala',
        nextFollowUpAt: '2027-02-01T10:00:00Z',
      }),
    ]);
    expect(cur).toEqual({
      status: 'lead',
      lastFollowUpAt: '2027-01-22T10:00:00Z',
      nextFollowUpAt: '2027-02-01T10:00:00Z',
      lastActorName: 'Bala',
      records: 2,
    });
  });

  it('works out the status before a given date', () => {
    const list = [
      rec({
        id: 'a',
        status: 'discussing',
        followedUpAt: '2027-01-20T10:00:00Z',
      }),
      rec({ id: 'b', status: 'lead', followedUpAt: '2027-01-25T10:00:00Z' }),
    ];
    expect(statusBefore(list, '2027-01-19T00:00:00Z')).toBe('pending');
    expect(statusBefore(list, '2027-01-22T00:00:00Z')).toBe('discussing');
    expect(statusBefore(list, '2027-01-26T00:00:00Z')).toBe('lead');
  });

  it('merges server records with ones not uploaded yet, each once', () => {
    const server = [rec({ id: 'a' }), rec({ id: 'b', followedUpAt: '2027-01-21T10:00:00Z' })];
    const local = [
      rec({ id: 'b', followedUpAt: '2027-01-21T10:00:00Z' }),
      rec({ id: 'c', followedUpAt: '2027-01-23T10:00:00Z', recordedAt: null }),
    ];
    const merged = mergeRecords(server, local, new Set(['c']));
    expect(merged.map((r) => [r.id, !!r.pending])).toEqual([
      ['c', true],
      ['b', false],
      ['a', false],
    ]);
  });
});

describe('follow-up totals', () => {
  it('counts statuses, followed-up and overdue cards', () => {
    const now = Date.parse('2027-02-01T00:00:00Z');
    const totals = followUpTotals(
      [
        {
          status: 'pending',
          lastFollowUpAt: null,
          nextFollowUpAt: null,
          lastActorName: '',
          records: 0,
        },
        {
          status: 'discussing',
          lastFollowUpAt: 'x',
          nextFollowUpAt: '2027-01-30T00:00:00Z',
          lastActorName: 'A',
          records: 2,
        },
        {
          status: 'lead',
          lastFollowUpAt: 'x',
          nextFollowUpAt: null,
          lastActorName: 'B',
          records: 1,
        },
        {
          status: 'not_interested',
          lastFollowUpAt: 'x',
          nextFollowUpAt: '2027-01-30T00:00:00Z',
          lastActorName: 'B',
          records: 1,
        },
      ],
      now,
    );
    expect(totals).toMatchObject({ cards: 4, followedUp: 3, overdue: 1 });
    expect(totals.byStatus).toMatchObject({
      pending: 1,
      discussing: 1,
      lead: 1,
      not_interested: 1,
      customer: 0,
      wrong_contact: 0,
    });
    expect(percent(3, 4)).toBe(75);
    expect(percent(0, 0)).toBe(0);
  });
});

const activity = (over: Partial<EventActivity>): EventActivity => ({
  id: 1,
  kind: 'contact_scanned',
  userId: 'user_K',
  actorName: 'Kelvin',
  subjectName: 'ABC Technologies',
  sharedContactId: 's1',
  createdAt: '2027-01-20T10:00:00Z',
  details: {},
  ...over,
});

describe('activity feed', () => {
  it('describes each kind of event', () => {
    expect(describeActivity(activity({ subjectName: 'Priya', details: { company: 'Acme' } }))).toBe(
      'Kelvin scanned a new business card: Priya (Acme)',
    );
    expect(
      describeActivity(
        activity({
          kind: 'follow_up_recorded',
          actorName: 'Amit',
          details: { status: 'discussing' },
        }),
      ),
    ).toBe('Amit followed up with ABC Technologies · Still discussing');
    expect(
      describeActivity(
        activity({
          kind: 'follow_up_status_changed',
          details: { status: 'discussing' },
        }),
      ),
    ).toBe('Kelvin changed ABC Technologies to Still discussing');
    expect(describeActivity(activity({ kind: 'lead_converted' }))).toBe('Kelvin converted ABC Technologies into a lead');
    expect(describeActivity(activity({ kind: 'customer_converted' }))).toBe('Kelvin converted ABC Technologies into a customer');
    expect(
      describeActivity(
        activity({
          kind: 'member_joined',
          actorName: 'Rahul',
          subjectName: 'Kelvin',
          details: { invitedBy: 'Kelvin', invitedById: 'user_K' },
        }),
      ),
    ).toBe('Rahul joined the event · invited by Kelvin');
    expect(
      describeActivity(
        activity({
          kind: 'member_joined',
          userId: 'user_R',
          actorName: 'Rahul',
          details: { invitedBy: 'Kelvin', invitedById: 'user_K' },
        }),
        {
          myId: 'user_K',
        },
      ),
    ).toBe('Rahul joined the event · invited by you');
    expect(
      describeActivity(activity({ kind: 'invitation_created' }), {
        myId: 'user_K',
      }),
    ).toBe('You created an invitation link');
    expect(describeActivity(activity({ kind: 'something_new' }))).toBe('Kelvin updated the event');
  });

  it('uses a meaningful icon and colour per kind', () => {
    expect(activityVisual(activity({ kind: 'member_joined' }))).toEqual({
      icon: 'icon:UserPlus',
      tone: 'success',
    });
    expect(activityVisual(activity({ kind: 'contact_scanned' }))).toEqual({
      icon: 'icon:ScanLine',
      tone: 'accent',
    });
    expect(activityVisual(activity({ kind: 'invitation_created' }))).toEqual({
      icon: 'icon:Send',
      tone: 'info',
    });
    expect(
      activityVisual(
        activity({
          kind: 'follow_up_recorded',
          details: { status: 'discussing' },
        }),
      ).icon,
    ).toBe('icon:CircleCheck');
    expect(
      activityVisual(
        activity({
          kind: 'follow_up_recorded',
          details: { status: 'pending' },
        }),
      ).icon,
    ).toBe('icon:Clock');
    expect(
      activityVisual(
        activity({
          kind: 'follow_up_status_changed',
          details: { status: 'not_interested' },
        }),
      ),
    ).toEqual({
      icon: 'icon:CircleX',
      tone: 'danger',
    });
    expect(activityVisual(activity({ kind: 'lead_converted' })).icon).toBe('icon:TrendingUp');
    expect(activityVisual(activity({ kind: 'customer_converted' })).icon).toBe('icon:Trophy');
    expect(activityVisual(activity({ kind: 'contact_updated' })).icon).toBe('icon:Pencil');
    expect(activityVisual(activity({ kind: 'follow_up_scheduled' })).icon).toBe('icon:CalendarClock');
  });
});

describe('server statistics mapping', () => {
  it('reads the overview defensively', () => {
    const o = mapOverview({
      totals: {
        cards: '3',
        followedUp: 2,
        followUps: 4,
        overdue: 1,
        byStatus: { lead: 1, discussing: '1' },
      },
      members: [
        {
          userId: 'user_A',
          name: '',
          role: 'owner',
          status: 'left',
          cardsScanned: 2,
          followUps: 3,
          conversions: 1,
        },
      ],
      contacts: [{ id: 's1', status: 'lead', records: 2 }],
    });
    expect(o.totals).toEqual({
      cards: 3,
      followedUp: 2,
      followUps: 4,
      overdue: 1,
      byStatus: { lead: 1, discussing: 1 },
    });
    expect(o.members[0]).toEqual({
      userId: 'user_A',
      name: 'Member',
      role: 'owner',
      status: 'left',
      cardsScanned: 2,
      followUps: 3,
      conversions: 1,
    });
    expect(o.contacts[0]).toMatchObject({
      id: 's1',
      status: 'lead',
      lastFollowUpAt: null,
      records: 2,
    });
    expect(mapOverview(null).members).toEqual([]);
  });
});

describe('home Events section', () => {
  const today = new Date(2027, 1, 10, 12);
  const ev = (over: Partial<EventOverview>): EventOverview => ({
    eventId: 'e',
    name: 'Expo',
    location: '',
    city: '',
    startsOn: null,
    endsOn: null,
    startTime: '',
    endTime: '',
    role: 'member',
    ownerName: '',
    memberCount: 1,
    contactCount: 0,
    followedUpCount: 0,
    lastActivity: null,
    joinedAt: '2027-02-01T00:00:00Z',
    ...over,
  });

  it('knows whether an event is live, upcoming or over', () => {
    expect(eventPhase('2027-02-09', '2027-02-11', today)).toBe('live');
    expect(eventPhase('2027-02-10', null, today)).toBe('live');
    expect(eventPhase('2027-02-12', '2027-02-13', today)).toBe('upcoming');
    expect(eventPhase('2027-02-01', '2027-02-03', today)).toBe('ended');
    expect(eventPhase(null, null, today)).toBe('undated');
  });

  it('shows running events first, then the most recently active, and hides long-finished quiet ones', () => {
    const list = [
      ev({
        eventId: 'old',
        startsOn: '2026-10-01',
        endsOn: '2026-10-02',
        joinedAt: '2026-09-01T00:00:00Z',
      }),
      ev({
        eventId: 'ended-recent',
        startsOn: '2027-02-01',
        endsOn: '2027-02-02',
        joinedAt: '2027-02-09T00:00:00Z',
      }),
      ev({
        eventId: 'upcoming',
        startsOn: '2027-03-01',
        joinedAt: '2027-01-01T00:00:00Z',
      }),
      ev({
        eventId: 'live',
        startsOn: '2027-02-10',
        joinedAt: '2027-01-01T00:00:00Z',
      }),
    ];
    expect(homeEvents(list, today).map((e) => e.eventId)).toEqual(['live', 'upcoming', 'ended-recent']);
  });
});
