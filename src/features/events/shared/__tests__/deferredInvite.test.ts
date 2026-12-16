/**
 * Deferred invitations: someone without the app scans an invitation, installs
 * the app from the web invitation page, opens it and signs in with Google. The
 * invitation must be recovered without scanning again, handled exactly once,
 * and joining must still go through the server's checks.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { redirectSystemPath } from '@/app/+native-intent';

import { SharedEventError } from '../api';
import {
  captureDeferredInvite,
  clearPendingInvite,
  loadPendingInvite,
  parseReferrerToken,
  PENDING_MAX_AGE_MS,
  rememberInviteLink,
  resetDeferredInviteStateForTests,
  savePendingInvite,
  skipDeferredInviteCheck,
  usePendingInviteStore,
  type DeferredSources,
} from '../deferred';
import { handlePendingInvite, type PendingInviteDeps } from '../PendingInviteHandler';
import type { InvitationPreview } from '../types';

process.env.EXPO_PUBLIC_CARD_BASE_URL = 'https://cards.example.app';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('../api', () => {
  class SharedEventError extends Error {
    constructor(
      message: string,
      readonly forbidden = false,
      readonly offline = false,
    ) {
      super(message);
    }
  }
  return { SharedEventError, previewInvitation: jest.fn(), acceptInvitation: jest.fn() };
});

const TOKEN = 'ab'.repeat(32);
const OTHER = 'cd'.repeat(32);
const SITE = 'https://cards.example.app';

const flush = () => new Promise((r) => setTimeout(r, 0));

function sources(over: Partial<DeferredSources> = {}): DeferredSources & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    installReferrer: over.installReferrer ?? (async () => (calls.push('referrer'), '')),
    hasClipboardText: over.hasClipboardText ?? (async () => (calls.push('hasClipboard'), false)),
    clipboardText: over.clipboardText ?? (async () => (calls.push('clipboard'), '')),
  };
}

const validPreview = (status: 'valid' | 'member' | 'owner' = 'valid'): InvitationPreview => ({
  status,
  expiresAt: '2027-01-27T00:00:00Z',
  ownerName: 'Asha',
  memberCount: 2,
  event: {
    id: 'e0000000-0000-0000-0000-00000000000a',
    name: 'Expo 2027',
    location: 'Hall 4',
    city: 'Bengaluru',
    address: '',
    startsOn: null,
    endsOn: null,
    startTime: '',
    endTime: '',
    organizer: 'Canares',
    description: '',
  },
});

function deps(over: Partial<PendingInviteDeps> = {}) {
  return {
    preview: jest.fn(async () => validPreview()),
    accept: jest.fn(async () => 'e0000000-0000-0000-0000-00000000000a'),
    openEvent: jest.fn(),
    openJoinScreen: jest.fn(),
    notify: jest.fn(),
    ...over,
  } satisfies PendingInviteDeps;
}

beforeEach(async () => {
  await resetDeferredInviteStateForTests();
});

describe('Play install referrer', () => {
  it('reads invite=<token> however Play encodes it', () => {
    expect(parseReferrerToken(`invite=${TOKEN}`)).toBe(TOKEN);
    expect(parseReferrerToken(`invite%3D${TOKEN}`)).toBe(TOKEN);
    expect(parseReferrerToken(`utm_source=web&invite=${TOKEN.toUpperCase()}&utm_medium=qr`)).toBe(TOKEN);
    expect(parseReferrerToken('utm_source=google-play&utm_medium=organic')).toBeNull();
    expect(parseReferrerToken(`invite=${TOKEN}x`)).toBeNull();
    expect(parseReferrerToken('')).toBeNull();
    expect(parseReferrerToken(null)).toBeNull();
  });
});

describe('first launch after install (signed out)', () => {
  it('recovers the invitation from the Play install referrer and marks it for auto-join', async () => {
    const src = sources({ installReferrer: async () => `invite=${TOKEN}` });
    await expect(captureDeferredInvite(src)).resolves.toEqual({ token: TOKEN, source: 'install_referrer' });
    expect(usePendingInviteStore.getState().pending).toMatchObject({ token: TOKEN, autoJoin: true, source: 'install_referrer' });
    expect(src.calls).not.toContain('clipboard'); // the referrer is enough; the clipboard is not read
  });

  it('recovers the invitation link the web page copied when the APK was downloaded directly', async () => {
    const src = sources({
      installReferrer: async () => {
        throw new Error('FEATURE_NOT_SUPPORTED'); // not installed from Google Play
      },
      hasClipboardText: async () => true,
      clipboardText: async () => `${SITE}/invite/${TOKEN}`,
    });
    await expect(captureDeferredInvite(src)).resolves.toEqual({ token: TOKEN, source: 'clipboard' });
    expect(usePendingInviteStore.getState().pending).toMatchObject({ token: TOKEN, autoJoin: true });
  });

  it('ignores clipboard text that is not an invitation link on our site', async () => {
    for (const text of [TOKEN, `https://evil.example/invite/${TOKEN}`, 'hello']) {
      await resetDeferredInviteStateForTests();
      const src = sources({ hasClipboardText: async () => true, clipboardText: async () => text });
      await expect(captureDeferredInvite(src)).resolves.toBeNull();
      expect(usePendingInviteStore.getState().pending).toBeNull();
    }
  });

  it('looks only once per install, so leaving the event later never re-joins it', async () => {
    const src = sources({ installReferrer: async () => `invite=${TOKEN}` });
    await captureDeferredInvite(src);
    await clearPendingInvite(TOKEN); // handled after sign-in
    const again = sources({ installReferrer: async () => `invite=${TOKEN}` });
    await expect(captureDeferredInvite(again)).resolves.toBeNull();
    expect(again.calls).toEqual([]);
    expect(usePendingInviteStore.getState().pending).toBeNull();
  });

  it('never looks on phones where someone already uses the app (updates)', async () => {
    await skipDeferredInviteCheck();
    const src = sources({ hasClipboardText: async () => true, clipboardText: async () => `${SITE}/invite/${TOKEN}` });
    await expect(captureDeferredInvite(src)).resolves.toBeNull();
    expect(usePendingInviteStore.getState().pending).toBeNull();
  });

  it('a failure in either source is not fatal', async () => {
    const src = sources({
      installReferrer: async () => {
        throw new Error('SERVICE_UNAVAILABLE');
      },
      hasClipboardText: async () => {
        throw new Error('denied');
      },
    });
    await expect(captureDeferredInvite(src)).resolves.toBeNull();
  });
});

describe('pending invitation storage', () => {
  it('survives an app restart (interrupted install / sign-in later)', async () => {
    await savePendingInvite(TOKEN, 'clipboard', true, 1_000);
    usePendingInviteStore.setState({ pending: null, loaded: false }); // "restart"
    await expect(loadPendingInvite(2_000)).resolves.toMatchObject({ token: TOKEN, autoJoin: true });
  });

  it('drops entries older than any invitation can live', async () => {
    await savePendingInvite(TOKEN, 'clipboard', true, 1_000);
    usePendingInviteStore.setState({ pending: null, loaded: false });
    await expect(loadPendingInvite(1_000 + PENDING_MAX_AGE_MS + 1)).resolves.toBeNull();
    expect(await AsyncStorage.getItem('tessera.pendingInvite.v1')).toBeNull();
  });

  it('ignores corrupted storage', async () => {
    await AsyncStorage.setItem('tessera.pendingInvite.v1', '{"token":"nope"}');
    await expect(loadPendingInvite()).resolves.toBeNull();
  });

  it('a later plain link for the same invitation keeps the consent given on the web page', async () => {
    await savePendingInvite(TOKEN, 'web_button', true);
    await savePendingInvite(TOKEN, 'link', false);
    expect(usePendingInviteStore.getState().pending).toMatchObject({ token: TOKEN, autoJoin: true });
    await savePendingInvite(OTHER, 'link', false);
    expect(usePendingInviteStore.getState().pending).toMatchObject({ token: OTHER, autoJoin: false });
  });

  it('a link recorded while storage is being read is not lost', async () => {
    await AsyncStorage.setItem('tessera.pendingInvite.v1', JSON.stringify({ token: OTHER, source: 'link', autoJoin: false, savedAt: 1 }));
    usePendingInviteStore.setState({ pending: null, loaded: false });
    rememberInviteLink(`${SITE}/invite/${TOKEN}`, 5);
    await expect(loadPendingInvite(10)).resolves.toMatchObject({ token: TOKEN });
  });

  it('clearing only drops the invitation it was asked to', async () => {
    await savePendingInvite(TOKEN, 'link', false);
    await clearPendingInvite(OTHER);
    expect(usePendingInviteStore.getState().pending?.token).toBe(TOKEN);
    await clearPendingInvite(TOKEN);
    expect(usePendingInviteStore.getState().pending).toBeNull();
  });
});

describe('links the app is opened with', () => {
  it('records App Links and app-scheme invitations as pending and keeps the router where it is', async () => {
    expect(redirectSystemPath({ path: `${SITE}/invite/${TOKEN}`, initial: true })).toBe('/');
    await flush();
    expect(usePendingInviteStore.getState().pending).toMatchObject({ token: TOKEN, autoJoin: false, source: 'link' });

    expect(redirectSystemPath({ path: `tessera://invite/${OTHER}?via=web`, initial: false })).toBeNull();
    await flush();
    expect(usePendingInviteStore.getState().pending).toMatchObject({ token: OTHER, autoJoin: true, source: 'web_button' });
  });

  it('still understands links made by the previous version', async () => {
    expect(redirectSystemPath({ path: `tessera://events/join?token=${TOKEN}`, initial: false })).toBeNull();
    await flush();
    expect(usePendingInviteStore.getState().pending?.token).toBe(TOKEN);
  });

  it('leaves every other link alone', () => {
    expect(redirectSystemPath({ path: `${SITE}/c/AbCdEf1234567x`, initial: false })).toBe(`${SITE}/c/AbCdEf1234567x`);
    expect(redirectSystemPath({ path: TOKEN, initial: false })).toBe(TOKEN);
    expect(usePendingInviteStore.getState().pending).toBeNull();
  });
});

describe('after Google sign-in', () => {
  it('auto-join: validates with the server, joins and opens the event dashboard', async () => {
    await savePendingInvite(TOKEN, 'install_referrer', true);
    const d = deps();
    await expect(handlePendingInvite(usePendingInviteStore.getState().pending!, d)).resolves.toBe('joined');
    expect(d.preview).toHaveBeenCalledWith(TOKEN);
    expect(d.accept).toHaveBeenCalledWith(TOKEN);
    expect(d.openEvent).toHaveBeenCalledWith('e0000000-0000-0000-0000-00000000000a');
    expect(d.notify).toHaveBeenCalledWith('success', expect.stringContaining('Expo 2027'));
    expect(usePendingInviteStore.getState().pending).toBeNull(); // handled once
  });

  it('plain links never join by themselves: they open the Join screen (Accept / Decline)', async () => {
    await savePendingInvite(TOKEN, 'link', false);
    const d = deps();
    await expect(handlePendingInvite(usePendingInviteStore.getState().pending!, d)).resolves.toBe('join-screen');
    expect(d.accept).not.toHaveBeenCalled();
    expect(d.openJoinScreen).toHaveBeenCalledWith(TOKEN);
  });

  it.each(['expired', 'revoked', 'used_up', 'removed', 'invalid'] as const)(
    'a %s invitation is not joined and the Join screen explains why',
    async (status) => {
      await savePendingInvite(TOKEN, 'clipboard', true);
      const d = deps({ preview: jest.fn(async () => ({ status }) as InvitationPreview) });
      await expect(handlePendingInvite(usePendingInviteStore.getState().pending!, d)).resolves.toBe('join-screen');
      expect(d.accept).not.toHaveBeenCalled();
      expect(d.openJoinScreen).toHaveBeenCalledWith(TOKEN);
    },
  );

  it('already a member (or the owner): just opens the event, no duplicate membership', async () => {
    await savePendingInvite(TOKEN, 'clipboard', true);
    const d = deps({ preview: jest.fn(async () => validPreview('member')) });
    await expect(handlePendingInvite(usePendingInviteStore.getState().pending!, d)).resolves.toBe('opened-event');
    expect(d.accept).not.toHaveBeenCalled();
    expect(d.openEvent).toHaveBeenCalledWith('e0000000-0000-0000-0000-00000000000a');
  });

  it('offline: keeps the invitation for when the connection returns', async () => {
    await savePendingInvite(TOKEN, 'install_referrer', true);
    const d = deps({ preview: jest.fn(async () => Promise.reject(new SharedEventError('No connection.', false, true))) });
    await expect(handlePendingInvite(usePendingInviteStore.getState().pending!, d)).resolves.toBe('offline');
    expect(usePendingInviteStore.getState().pending?.token).toBe(TOKEN);
    expect(d.openJoinScreen).not.toHaveBeenCalled();
  });

  it('the server refusing the join (e.g. used up meanwhile) is shown, never silently dropped', async () => {
    await savePendingInvite(TOKEN, 'install_referrer', true);
    const d = deps({ accept: jest.fn(async () => Promise.reject(new SharedEventError('This invitation has already been used.', true))) });
    await expect(handlePendingInvite(usePendingInviteStore.getState().pending!, d)).resolves.toBe('join-screen');
    expect(d.openJoinScreen).toHaveBeenCalledWith(TOKEN);
    expect(d.openEvent).not.toHaveBeenCalled();
  });
});
