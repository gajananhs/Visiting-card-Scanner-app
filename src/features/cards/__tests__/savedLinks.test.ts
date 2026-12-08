import { checkUrl, decodeQrFromImage, isOpenableUrl } from '../savedLinks';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/ids', () => {
  const { randomUUID } = jest.requireActual('node:crypto');
  return { ...jest.requireActual('@/lib/ids'), uuid: () => randomUUID() };
});

describe('checkUrl', () => {
  it.each([
    ['https://example.com/me', 'https://example.com/me'],
    ['  http://cards.example.co.in/c/AbC123?ref=qr#top  ', 'http://cards.example.co.in/c/AbC123?ref=qr#top'],
    ['example.com/my-card', 'https://example.com/my-card'],
    ['HTTPS://Example.COM', 'HTTPS://Example.COM'],
  ])('accepts %s', (input, url) => {
    expect(checkUrl(input)).toEqual({ ok: true, url });
  });

  it.each([
    ['', 'Paste a link first.'],
    ['   ', 'Paste a link first.'],
    ['my card link', 'A link can’t contain spaces.'],
    ['javascript:alert(1)', 'Only web links starting with http:// or https:// can be saved.'],
    ['ftp://example.com/file', 'Only web links starting with http:// or https:// can be saved.'],
    ['mailto:me@example.com', 'Only web links starting with http:// or https:// can be saved.'],
    ['notalink', 'That doesn’t look like a valid link.'],
    ['http://', 'That doesn’t look like a valid link.'],
    ['https://localhost/card', 'That doesn’t look like a valid link.'],
    ['https://-.-', 'That doesn’t look like a valid link.'],
  ])('rejects %p', (input, error) => {
    expect(checkUrl(input)).toEqual({ ok: false, error });
  });

  it('rejects very long links', () => {
    const r = checkUrl(`https://example.com/${'a'.repeat(2100)}`);
    expect(r).toEqual({ ok: false, error: 'This link is too long to save.' });
  });
});

describe('isOpenableUrl', () => {
  it('is true only for web links', () => {
    expect(isOpenableUrl('https://example.com')).toBe(true);
    expect(isOpenableUrl(' http://example.com/x ')).toBe(true);
    expect(isOpenableUrl('BEGIN:VCARD\nFN:A\nEND:VCARD')).toBe(false);
    expect(isOpenableUrl('hello world')).toBe(false);
  });
});

describe('decodeQrFromImage', () => {
  it('returns the data of a readable QR code unchanged', async () => {
    const data = 'https://example.com/c/AbC123?utm=print';
    const scan = jest.fn().mockResolvedValue([{ data }]);
    expect(await decodeQrFromImage('file:///qr.png', scan)).toEqual({ ok: true, data });
    expect(scan).toHaveBeenCalledWith('file:///qr.png');
  });

  it('keeps non-URL payloads such as vCards', async () => {
    const data = 'BEGIN:VCARD\nVERSION:3.0\nFN:Priya Rao\nEND:VCARD';
    expect(await decodeQrFromImage('x', async () => [{ data }])).toEqual({ ok: true, data });
  });

  it('skips empty results and takes the first usable code', async () => {
    const r = await decodeQrFromImage('x', async () => [{ data: '  ' }, { data: 'https://a.example' }]);
    expect(r).toEqual({ ok: true, data: 'https://a.example' });
  });

  it('reports a clear error when the image has no QR code', async () => {
    const r = await decodeQrFromImage('x', async () => []);
    expect(r).toEqual({ ok: false, error: expect.stringContaining('No readable QR code') });
  });

  it('reports an error instead of throwing when the image cannot be read', async () => {
    const r = await decodeQrFromImage('x', async () => {
      throw new Error('decode failed');
    });
    expect(r).toEqual({ ok: false, error: expect.stringContaining('couldn’t be read') });
  });

  it('refuses payloads too large to save', async () => {
    const r = await decodeQrFromImage('x', async () => [{ data: 'a'.repeat(2500) }]);
    expect(r).toEqual({ ok: false, error: expect.stringContaining('too much data') });
  });
});

/* eslint-disable @typescript-eslint/no-require-imports -- modules are re-required after jest.resetModules() to simulate an app restart */
describe('saved links store', () => {
  const KEY = 'tessera.saved-links';
  const storage = () => {
    const mod = require('@react-native-async-storage/async-storage');
    return mod.default ?? mod;
  };
  const load = () => (require('../savedLinks') as typeof import('../savedLinks')).useSavedLinks;

  beforeEach(async () => {
    jest.resetModules();
    await storage().clear();
  });

  it('saves the original data, newest first, and ignores duplicates', () => {
    const store = load();
    expect(store.getState().add('link', 'https://example.com/a')).toBe(true);
    expect(store.getState().add('qr', 'https://example.com/b?x=1')).toBe(true);
    expect(store.getState().add('link', 'https://example.com/a')).toBe(false);
    const items = store.getState().items;
    expect(items.map((i) => [i.kind, i.data])).toEqual([
      ['qr', 'https://example.com/b?x=1'],
      ['link', 'https://example.com/a'],
    ]);
    expect(items[0].id).not.toBe(items[1].id);
  });

  it('removes only the chosen entry', () => {
    const store = load();
    store.getState().add('link', 'https://example.com/a');
    store.getState().add('link', 'https://example.com/b');
    store.getState().remove(store.getState().items[0].id);
    expect(store.getState().items.map((i) => i.data)).toEqual(['https://example.com/a']);
  });

  it('is still there after the app restarts', async () => {
    const first = load();
    first.getState().add('qr', 'BEGIN:VCARD\nFN:A\nEND:VCARD');
    first.getState().add('link', 'https://example.com/me');
    const saved = first.getState().items;
    await new Promise((r) => setTimeout(r, 0));
    const persisted = await storage().getItem(KEY);
    expect(persisted).toContain('https://example.com/me');

    // A new JS runtime starts with the same AsyncStorage contents.
    jest.resetModules();
    await storage().setItem(KEY, persisted as string);
    const second = load();
    await second.persist.rehydrate();

    expect(second.getState().items).toEqual(saved);
    expect(second.getState().items).toHaveLength(2);
  });
});
