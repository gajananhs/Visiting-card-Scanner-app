import { inviteLink, inviteShareMessage, isInviteToken, parseInviteLink, parseInviteToken, parseOwnInviteUrl } from '../invite';

const TOKEN = 'ab'.repeat(32);
const SITE = 'https://cards.example.app';

describe('invitation links', () => {
  it('builds an HTTPS invitation link on the card site (works with or without the app)', () => {
    expect(inviteLink(TOKEN, SITE)).toBe(`${SITE}/invite/${TOKEN}`);
    expect(inviteLink(TOKEN, `${SITE}/`)).toBe(`${SITE}/invite/${TOKEN}`);
  });

  it('falls back to the app scheme when no https card site is configured', () => {
    expect(inviteLink(TOKEN, '')).toBe(`tessera://invite/${TOKEN}`);
    expect(inviteLink(TOKEN, 'http://insecure.example')).toBe(`tessera://invite/${TOKEN}`);
  });

  it('reads the token from a scanned QR, a pasted link or a bare code', () => {
    expect(parseInviteToken(inviteLink(TOKEN, SITE))).toBe(TOKEN);
    expect(parseInviteToken(`tessera://invite/${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteToken(`/invite/${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteToken(`  ${TOKEN.toUpperCase()}  `)).toBe(TOKEN);
    // Links made by the previous version keep working.
    expect(parseInviteToken(`tessera://events/join?token=${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteToken(`exp://192.168.1.2:8081/--/events/join?token=${TOKEN}`)).toBe(TOKEN);
    // Pasting the whole shared message works too: the link inside it is found.
    expect(parseInviteToken(inviteShareMessage('Expo', TOKEN, '2027-01-01T00:00:00Z', SITE))).toBe(TOKEN);
  });

  it('marks links from the web invitation page button', () => {
    expect(parseInviteLink(`tessera://invite/${TOKEN}?via=web`)).toEqual({ token: TOKEN, viaWeb: true });
    expect(parseInviteLink(`${SITE}/invite/${TOKEN}`)).toEqual({ token: TOKEN, viaWeb: false });
    expect(parseInviteLink(`${SITE}/invite/${TOKEN}?via=webx`)).toEqual({ token: TOKEN, viaWeb: false });
  });

  it('rejects anything that is not exactly an invitation', () => {
    expect(parseInviteToken('https://example.com/?token=' + TOKEN)).toBeNull(); // other paths
    expect(parseInviteToken(`https://example.com/a/invite/${TOKEN}`)).toBeNull(); // not right after the host
    expect(parseInviteToken(`https://example.com/invite/${TOKEN}x`)).toBeNull();
    expect(parseInviteToken(`tessera://c/AbCdEf1234567x`)).toBeNull();
    expect(parseInviteToken(`${SITE}/c/AbCdEf1234567x`)).toBeNull();
    expect(parseInviteToken('ab'.repeat(31))).toBeNull(); // too short
    expect(parseInviteToken(`tessera://events/join?token=${'zz'.repeat(32)}`)).toBeNull();
    expect(isInviteToken('ab'.repeat(32) + 'a')).toBe(false);
  });

  it('only trusts invitation links on our own site when reading the clipboard', () => {
    expect(parseOwnInviteUrl(`${SITE}/invite/${TOKEN}`, SITE)).toBe(TOKEN);
    expect(parseOwnInviteUrl(`Join us! ${SITE}/invite/${TOKEN.toUpperCase()} see you`, SITE)).toBe(TOKEN);
    expect(parseOwnInviteUrl(`tessera://invite/${TOKEN}`, SITE)).toBe(TOKEN);
    expect(parseOwnInviteUrl(`https://evil.example/invite/${TOKEN}`, SITE)).toBeNull();
    expect(parseOwnInviteUrl(`${SITE}.evil.example/invite/${TOKEN}`, SITE)).toBeNull();
    expect(parseOwnInviteUrl(TOKEN, SITE)).toBeNull(); // a bare hex string could be anything
    expect(parseOwnInviteUrl('', SITE)).toBeNull();
  });

  it('share message carries the link, the code and the expiry', () => {
    const msg = inviteShareMessage('Expo 2027', TOKEN, '2027-01-20T10:00:00Z', SITE);
    expect(msg).toContain('Expo 2027');
    expect(msg).toContain(`${SITE}/invite/${TOKEN}`);
    expect(msg).toContain(TOKEN);
    expect(msg).toMatch(/valid until/);
  });
});
