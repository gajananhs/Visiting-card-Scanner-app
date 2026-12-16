import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { parseInviteLink, parseOwnInviteUrl, isInviteToken } from './invite';

/**
 * Invitations that arrive before the person can act on them: the app was
 * opened from an invitation link while signed out, or it was just installed
 * from the web invitation page. The invitation is kept on the phone (not tied
 * to an account, since nobody is signed in yet) until it has been handled
 * after Google sign-in, so it survives restarts and never needs scanning again.
 *
 * Sources, in the order the app looks for them on the first launch after a
 * fresh install:
 *  1. Play Install Referrer: the web page's Google Play button carries
 *     `referrer=invite%3D<token>`; Google Play hands it to the installed app.
 *  2. Clipboard: the web page's Download button copies the invitation link
 *     (the page says so). Read once, only when the app has just been
 *     installed and nobody is signed in, and only links on our own card site.
 * Plus, at any time: an invitation link opened in the app (App Links,
 * `tessera://invite/…`, or the web page's "Open in the app" button).
 *
 * Only the token is stored. It is a bearer secret for joining, so it is never
 * logged, and it is dropped once the invitation has been handled.
 */

export type PendingInviteSource = 'link' | 'web_button' | 'install_referrer' | 'clipboard';

export interface PendingInvite {
  token: string;
  source: PendingInviteSource;
  /**
   * Join without another tap once signed in. Only for invitations that came
   * through the web invitation page, which tells the person that installing
   * and signing in will add them to the event. Plain links (e.g. scanned with
   * the camera by someone who already has the app) open the Join screen, where
   * the person accepts or declines.
   */
  autoJoin: boolean;
  savedAt: number;
}

const PENDING_KEY = 'tessera.pendingInvite.v1';
const CHECKED_KEY = 'tessera.deferredInviteChecked.v1';
/** Invitations last at most 30 days; anything older is certainly expired. */
export const PENDING_MAX_AGE_MS = 31 * 24 * 60 * 60 * 1000;

interface PendingInviteState {
  pending: PendingInvite | null;
  loaded: boolean;
}

export const usePendingInviteStore = create<PendingInviteState>(() => ({ pending: null, loaded: false }));

function isPendingInvite(v: unknown): v is PendingInvite {
  const p = v as PendingInvite;
  return (
    !!p &&
    typeof p.token === 'string' &&
    isInviteToken(p.token) &&
    typeof p.autoJoin === 'boolean' &&
    typeof p.savedAt === 'number' &&
    ['link', 'web_button', 'install_referrer', 'clipboard'].includes(p.source)
  );
}

export async function loadPendingInvite(now = Date.now()): Promise<PendingInvite | null> {
  let pending: PendingInvite | null = null;
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isPendingInvite(parsed) && now - parsed.savedAt < PENDING_MAX_AGE_MS) pending = parsed;
    else if (raw) await AsyncStorage.removeItem(PENDING_KEY);
  } catch {
    pending = null;
  }
  // A link that opened the app may already have been recorded in memory while
  // this read was in flight: the newer of the two wins.
  const inMemory = usePendingInviteStore.getState().pending;
  if (inMemory && (!pending || inMemory.savedAt >= pending.savedAt)) pending = inMemory;
  usePendingInviteStore.setState({ pending, loaded: true });
  return pending;
}

/**
 * Remembers an invitation. A newer one replaces an older one, except that a
 * repeat of the same token never downgrades auto-join consent the person
 * already gave on the web page.
 */
export async function savePendingInvite(
  token: string,
  source: PendingInviteSource,
  autoJoin: boolean,
  now = Date.now(),
): Promise<PendingInvite | null> {
  if (!isInviteToken(token)) return null;
  const current = usePendingInviteStore.getState().pending;
  const next: PendingInvite = {
    token,
    source: current?.token === token && current.autoJoin && !autoJoin ? current.source : source,
    autoJoin: autoJoin || (current?.token === token && current.autoJoin),
    savedAt: now,
  };
  usePendingInviteStore.setState({ pending: next, loaded: true });
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(next));
  } catch {
    // Kept in memory for this session at least.
  }
  return next;
}

/** Drops the pending invitation once it has been handled (only if it is still the same one). */
export async function clearPendingInvite(token?: string): Promise<void> {
  const current = usePendingInviteStore.getState().pending;
  if (token && current && current.token !== token) return;
  usePendingInviteStore.setState({ pending: null, loaded: true });
  try {
    await AsyncStorage.removeItem(PENDING_KEY);
  } catch {
    // Ignored: an unreadable entry is discarded on the next load.
  }
}

/** Records an invitation link the app was opened with. Returns its token, or null if it isn't one. */
export function rememberInviteLink(url: string, now = Date.now()): string | null {
  const info = parseInviteLink(url);
  if (!info || /^[0-9a-f]{64}$/i.test(url.trim())) return null; // bare codes are never "opened"
  void savePendingInvite(info.token, info.viaWeb ? 'web_button' : 'link', info.viaWeb, now);
  return info.token;
}

/** Reads `invite=<token>` from a Play install referrer string (URL-encoded or not). */
export function parseReferrerToken(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  let text = referrer;
  for (let i = 0; i < 2 && /%[0-9a-f]{2}/i.test(text); i++) {
    try {
      text = decodeURIComponent(text);
    } catch {
      break;
    }
  }
  const m = /(?:^|[&?])invite=([0-9a-fA-F]{64})(?=&|$)/.exec(text);
  return m ? m[1].toLowerCase() : null;
}

export interface DeferredSources {
  /** Play Install Referrer string; throws or returns '' when unavailable (e.g. installed outside Play). */
  installReferrer: () => Promise<string>;
  /** Current clipboard text, or '' (reading may show Android's "pasted" notice). */
  clipboardText: () => Promise<string>;
  hasClipboardText: () => Promise<boolean>;
}

export type DeferredResult = { token: string; source: 'install_referrer' | 'clipboard' } | null;

/**
 * Looks once per install for an invitation that was started on the web before
 * the app was installed. Must only run when nobody is signed in on this phone
 * (a fresh install): for someone already using the app, `skipDeferredInviteCheck`
 * is called instead so an update never reads their clipboard or reuses an old
 * install referrer.
 */
export async function captureDeferredInvite(sources: DeferredSources, now = Date.now()): Promise<DeferredResult> {
  try {
    if (await AsyncStorage.getItem(CHECKED_KEY)) return null;
  } catch {
    return null;
  }
  // Mark first: whatever happens, this runs once per install (no replays after
  // the person later leaves the event).
  await AsyncStorage.setItem(CHECKED_KEY, String(now)).catch(() => undefined);

  let found: DeferredResult = null;
  try {
    const token = parseReferrerToken(await sources.installReferrer());
    if (token) found = { token, source: 'install_referrer' };
  } catch {
    // Not installed from Google Play, or Play services unavailable.
  }
  if (!found) {
    try {
      if (await sources.hasClipboardText()) {
        const token = parseOwnInviteUrl(await sources.clipboardText());
        if (token) found = { token, source: 'clipboard' };
      }
    } catch {
      // Clipboard not readable.
    }
  }
  if (found) await savePendingInvite(found.token, found.source, true, now);
  return found;
}

/** For phones where someone is already signed in: never look for a deferred invitation. */
export async function skipDeferredInviteCheck(now = Date.now()): Promise<void> {
  try {
    if (!(await AsyncStorage.getItem(CHECKED_KEY))) await AsyncStorage.setItem(CHECKED_KEY, String(now));
  } catch {
    // Ignored.
  }
}

/** Test helper. */
export async function resetDeferredInviteStateForTests(): Promise<void> {
  usePendingInviteStore.setState({ pending: null, loaded: false });
  await AsyncStorage.multiRemove([PENDING_KEY, CHECKED_KEY]);
}
