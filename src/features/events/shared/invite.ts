/**
 * Event invitation links.
 *
 * A token is 64 lowercase hex characters (244 random bits made by the server).
 * The QR code holds an app link, `tessera://events/join?token=<token>`, which
 * opens the Join screen when the installed app handles it, and which the app's
 * own QR scanner recognises. People can also paste the link or the bare code
 * into Events → Join event. Scanning or opening a link never joins anyone: the
 * Join screen shows the event and waits for an explicit Accept.
 */
export const INVITE_TOKEN_RE = /^[0-9a-f]{64}$/;

export function isInviteToken(value: string): boolean {
  return INVITE_TOKEN_RE.test(value);
}

export function inviteLink(token: string, scheme = 'tessera'): string {
  return `${scheme}://events/join?token=${token}`;
}

/** Message for the share sheet: works even where app links are not clickable. */
export function inviteShareMessage(eventName: string, token: string, expiresAt: string): string {
  const until = new Date(expiresAt);
  const expiry = Number.isNaN(until.getTime()) ? '' : ` It expires on ${until.toLocaleDateString()}.`;
  return (
    `You're invited to join "${eventName}" on Event Card Scanner by Canares.${expiry}\n\n` +
    `Open this link on your phone: ${inviteLink(token)}\n\n` +
    `Or open the app, go to Events → Join event and paste this code:\n${token}`
  );
}

/** Extracts an invitation token from a scanned QR, a pasted link or a bare code; null if none. */
export function parseInviteToken(input: string): string | null {
  const text = input.trim();
  if (isInviteToken(text.toLowerCase())) return text.toLowerCase();
  const m = /[?&]token=([0-9a-fA-F]{64})(?:[&#\s]|$)/.exec(text);
  if (m && /(?:^|\/\/|\/)events\/join\b/i.test(text)) return m[1].toLowerCase();
  return null;
}
