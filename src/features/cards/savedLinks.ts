import AsyncStorage from '@react-native-async-storage/async-storage';
import { scanFromURLAsync } from 'expo-camera';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { uuid } from '@/lib/ids';

/**
 * QR codes and links the user already has (printed cards, another card app, a
 * website). They are stored exactly as imported or typed and never replaced by
 * a generated code. Kept apart from the digital cards so existing cards, their
 * sync and the database schema are untouched.
 */
export interface SavedLink {
  id: string;
  /** `qr` = decoded from an image, `link` = typed or pasted. */
  kind: 'qr' | 'link';
  /** The decoded QR payload, or the link, exactly as saved. */
  data: string;
  createdAt: string;
}

const MAX_LENGTH = 2000;
const HOST = /^([\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]{2,}$/u;

export type UrlCheck = { ok: true; url: string } | { ok: false; error: string };

/**
 * Validates a pasted link. Web links only. A bare domain such as
 * `example.com/me` gets `https://` so it can be opened; the preview shows the
 * result before anything is saved.
 */
export function checkUrl(input: string): UrlCheck {
  const text = input.trim();
  if (!text) return { ok: false, error: 'Paste a link first.' };
  if (/\s/.test(text)) return { ok: false, error: 'A link can’t contain spaces.' };
  if (text.length > MAX_LENGTH) return { ok: false, error: 'This link is too long to save.' };

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
  if (hasScheme && !/^https?:\/\//i.test(text)) {
    return { ok: false, error: 'Only web links starting with http:// or https:// can be saved.' };
  }
  const url = hasScheme ? text : `https://${text}`;

  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return { ok: false, error: 'That doesn’t look like a valid link.' };
  }
  if (!HOST.test(host)) return { ok: false, error: 'That doesn’t look like a valid link.' };
  return { ok: true, url };
}

/** True when the saved data is a web link that can be opened in the browser. */
export function isOpenableUrl(data: string): boolean {
  return /^https?:\/\/\S+$/i.test(data.trim());
}

export type DecodeResult = { ok: true; data: string } | { ok: false; error: string };

type Scanner = (uri: string) => Promise<{ data: string }[]>;

const defaultScanner: Scanner = (uri) => scanFromURLAsync(uri, ['qr']);

/** Reads the first QR code in an image. Never throws. */
export async function decodeQrFromImage(uri: string, scan: Scanner = defaultScanner): Promise<DecodeResult> {
  try {
    const found = await scan(uri);
    const data = found.map((r) => r.data).find((d) => typeof d === 'string' && d.trim().length > 0);
    if (!data) {
      return { ok: false, error: 'No readable QR code was found in that image. Try a sharper, well-lit picture of the code.' };
    }
    if (data.length > MAX_LENGTH) return { ok: false, error: 'This QR code holds too much data to save.' };
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'That image couldn’t be read. Choose a different picture of the QR code.' };
  }
}

interface SavedLinksState {
  items: SavedLink[];
  /** Returns false when the same data is already saved. */
  add: (kind: SavedLink['kind'], data: string) => boolean;
  remove: (id: string) => void;
}

export const useSavedLinks = create<SavedLinksState>()(
  persist(
    (set, get) => ({
      items: [],
      add: (kind, data) => {
        if (get().items.some((i) => i.data === data)) return false;
        const item: SavedLink = { id: uuid(), kind, data, createdAt: new Date().toISOString() };
        set({ items: [item, ...get().items] });
        return true;
      },
      remove: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
    }),
    {
      name: 'tessera.saved-links',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ items }) => ({ items }),
    },
  ),
);
