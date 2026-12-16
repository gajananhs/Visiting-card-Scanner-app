import { inviteLink, inviteShareMessage, isInviteToken, parseInviteToken } from '../invite';

const TOKEN = 'ab'.repeat(32);

describe('invitation links', () => {
  it('builds an app link that opens the Join screen', () => {
    expect(inviteLink(TOKEN)).toBe(`tessera://events/join?token=${TOKEN}`);
  });

  it('reads the token from a scanned QR, a pasted link or a bare code', () => {
    expect(parseInviteToken(inviteLink(TOKEN))).toBe(TOKEN);
    expect(parseInviteToken(`  ${TOKEN.toUpperCase()}  `)).toBe(TOKEN);
    expect(parseInviteToken(`exp://192.168.1.2:8081/--/events/join?token=${TOKEN}`)).toBe(TOKEN);
    // Pasting the whole shared message works too: the app link inside it is found.
    expect(parseInviteToken(inviteShareMessage('Expo', TOKEN, '2027-01-01T00:00:00Z'))).toBe(TOKEN);
  });

  it('rejects anything that is not exactly an invitation', () => {
    expect(parseInviteToken('https://example.com/?token=' + TOKEN)).toBeNull(); // other sites
    expect(parseInviteToken(`tessera://c/AbCdEf1234567x`)).toBeNull();
    expect(parseInviteToken('ab'.repeat(31))).toBeNull(); // too short
    expect(parseInviteToken(`tessera://events/join?token=${'zz'.repeat(32)}`)).toBeNull();
    expect(isInviteToken('ab'.repeat(32) + 'a')).toBe(false);
  });

  it('share message carries the link, the code and the expiry', () => {
    const msg = inviteShareMessage('Expo 2027', TOKEN, '2027-01-20T10:00:00Z');
    expect(msg).toContain('Expo 2027');
    expect(msg).toContain(inviteLink(TOKEN));
    expect(msg).toContain(TOKEN);
    expect(msg).toMatch(/expires on/);
  });
});
