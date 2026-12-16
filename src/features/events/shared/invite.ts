import { normalizeBaseUrl } from '@/features/cards/payload';

/**
 * Event invitation links.
 *
 * A token is 64 lowercase hex characters (244 random bits made by the server,
 * which keeps only its SHA-256). The QR code holds an HTTPS link on the public
 * card site, `https://<card site>/invite/<token>`:
 *
 * - With the app installed, Android App Links open it straight in the app,
 *   which shows the event and waits for an explicit Accept.
 * - Without the app, it opens the web invitation page (event, organizer,
 *   Download button). Installing from there and signing in recovers the
 *   invitation automatically (see `deferred.ts`).
 *
 * Older `tessera://events/join?token=…` links and bare codes still work.
 */
export const INVITE_TOKEN_RE = /^[0-9a-f]{64}$/;

export function isInviteToken(value: string): boolean {
  return INVITE_TOKEN_RE.test(value);
}

export function cardSiteBase(base: string | null | undefined = process.env.EXPO_PUBLIC_CARD_BASE_URL): string | null {
  const b = normalizeBaseUrl(base);
  return b && /^https:\/\//i.test(b) ? b : null;
}

/** The link the QR code holds: HTTPS when the card site is configured, else the app scheme. */
export function inviteLink(token: string, base: string | null | undefined = process.env.EXPO_PUBLIC_CARD_BASE_URL): string {
  const site = cardSiteBase(base);
  return site ? `${site}/invite/${token}` : `tessera://invite/${token}`;
}

/** Message for the share sheet (WhatsApp, email…): works for people with or without the app. */
export function inviteShareMessage(
  eventName: string,
  token: string,
  expiresAt: string,
  base: string | null | undefined = process.env.EXPO_PUBLIC_CARD_BASE_URL,
): string {
  const until = new Date(expiresAt);
  const expiry = Number.isNaN(until.getTime()) ? '' : ` The invitation is valid until ${until.toLocaleDateString()}.`;
  return (
    `You're invited to join "${eventName}" on Event Card Scanner by Canares.${expiry}\n\n` +
    `Open this link on your Android phone to see the event and get the app:\n${inviteLink(token, base)}\n\n` +
    `Already have the app? Go to Events → Join event and paste this code:\n${token}`
  );
}

export type InviteLinkInfo = { token: string; viaWeb: boolean };

/**
 * Reads an invitation from a link or code. Accepts
 *   https://<any host>/invite/<token>[?via=web]
 *   tessera://invite/<token>[?via=web]
 *   tessera://events/join?token=<token>  (and the same path on any host)
 *   a bare 64-hex code (case-insensitive)
 * `viaWeb` marks links opened from the web invitation page's button, where the
 * person was told that continuing joins the event.
 */
export function parseInviteLink(input: string): InviteLinkInfo | null {
  const text = input.trim();
  if (isInviteToken(text.toLowerCase())) return { token: text.toLowerCase(), viaWeb: false };
  // `/invite/<token>` right after the host (https://site/invite/…), as the
  // host of the app scheme (tessera://invite/…), or as a bare router path.
  const path = /(?:^|:\/\/[^/\s?#]*)\/?invite\/([0-9a-fA-F]{64})(?=$|[/?#\s])([^\s#]*)/.exec(text);
  if (path) {
    return { token: path[1].toLowerCase(), viaWeb: /[?&]via=web(?:&|$)/.test(path[2]) };
  }
  const m = /[?&]token=([0-9a-fA-F]{64})(?:[&#\s]|$)/.exec(text);
  if (m && /(?:^|\/\/|\/)events\/join\b/i.test(text)) return { token: m[1].toLowerCase(), viaWeb: false };
  return null;
}

/** Extracts an invitation token from a scanned QR, a pasted link or a bare code; null if none. */
export function parseInviteToken(input: string): string | null {
  return parseInviteLink(input)?.token ?? null;
}

/**
 * Stricter variant for text the app did not get from the person directly (the
 * clipboard at first launch): only full invitation links on our own card site
 * (or the app scheme) count, never bare hex or other hosts.
 */
export function parseOwnInviteUrl(
  text: string,
  base: string | null | undefined = process.env.EXPO_PUBLIC_CARD_BASE_URL,
): string | null {
  const site = cardSiteBase(base);
  const candidates = text.match(/(?:https:\/\/[^\s/]+|tessera:\/)\/invite\/[0-9a-fA-F]{64}/g) ?? [];
  for (const url of candidates) {
    const isOwn = url.startsWith('tessera://') || (site !== null && url.toLowerCase().startsWith(`${site.toLowerCase()}/invite/`));
    if (isOwn) return url.slice(-64).toLowerCase();
  }
  return null;
}
