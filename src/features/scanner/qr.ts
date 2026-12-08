import { router } from 'expo-router';

import { parseMeCard, parseVCard } from '@/features/vcard';
import { isValidSlug } from '@/lib/ids';
import { actionSheet } from '@/stores/dialogStore';
import { useScanStore } from '@/stores/scanStore';
import { getSettings } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import type { ContactDraft } from '@/types/models';

export type QrContent =
  | { kind: 'card'; slug: string }
  | { kind: 'contact'; draft: ContactDraft }
  | { kind: 'url'; url: string }
  | { kind: 'text'; text: string };

/** Classifies the payload of a scanned QR code. Pure — unit tested. */
export function classifyQr(data: string, cardBaseUrl = process.env.EXPO_PUBLIC_CARD_BASE_URL ?? ''): QrContent {
  const text = data.trim();
  const defaultCountry = getSettings().defaultCountry;

  const vcard = /BEGIN:VCARD/i.test(text) ? parseVCard(text, defaultCountry) : null;
  if (vcard) return { kind: 'contact', draft: vcard };
  const mecard = /^MECARD:/i.test(text) ? parseMeCard(text, defaultCountry) : null;
  if (mecard) return { kind: 'contact', draft: mecard };

  const slugFrom = (path: string) => {
    const m = /^\/?c\/([A-Za-z0-9]+)\/?$/.exec(path);
    return m && isValidSlug(m[1]) ? m[1] : null;
  };
  if (/^tessera:\/\//i.test(text)) {
    const slug = slugFrom(text.replace(/^tessera:\/\//i, ''));
    if (slug) return { kind: 'card', slug };
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const base = cardBaseUrl ? new URL(cardBaseUrl) : null;
      if (base && url.host === base.host) {
        const slug = slugFrom(url.pathname);
        if (slug) return { kind: 'card', slug };
      }
    } catch {
      // fall through
    }
    return { kind: 'url', url: text };
  }
  return { kind: 'text', text };
}

/**
 * Acts on a scanned QR code from the camera. Returns false when nothing was
 * done, so the scanner can keep looking.
 */
export async function handleScannedQr(data: string): Promise<boolean> {
  const content = classifyQr(data);
  switch (content.kind) {
    case 'card':
      router.replace({ pathname: '/c/[slug]', params: { slug: content.slug } });
      return true;
    case 'contact': {
      const store = useScanStore.getState();
      store.clearCapture();
      useScanStore.setState({ status: 'ready', draft: content.draft, confidences: {}, unassigned: [] });
      router.replace('/scan/review');
      return true;
    }
    case 'url': {
      const choice = await actionSheet({
        title: "This QR code isn't a contact",
        message: content.url,
        options: [{ label: 'Open link', value: 'open' }],
      });
      if (choice === 'open') {
        const { openBrowserAsync } = await import('expo-web-browser');
        await openBrowserAsync(content.url);
        return true;
      }
      return false;
    }
    default:
      toast.info('That QR code doesn’t contain contact details.');
      return false;
  }
}
