import { Linking } from 'react-native';

import { confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';

import { normalizeUrl } from './posterParse';

/** Host name shown before opening a link, so the user can see where it goes. */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Opens a web link from a scanned poster or QR code only after the user has
 * seen the full address and confirmed. Non-web schemes are refused.
 */
export async function confirmOpenLink(raw: string): Promise<boolean> {
  const url = normalizeUrl(raw);
  if (!url) {
    toast.error('That is not a web link Event Card Scanner can open.');
    return false;
  }
  const ok = await confirm({
    title: `Open ${linkHost(url)}?`,
    message: `${url}\n\nThis link came from a scanned poster or QR code. Only open links you trust.`,
    confirmLabel: 'Open link',
    cancelLabel: 'Cancel',
  });
  if (!ok) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    toast.error("Couldn't open the link.");
    return false;
  }
}
