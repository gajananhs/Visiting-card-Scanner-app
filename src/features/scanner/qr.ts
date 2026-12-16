import { router } from 'expo-router';

import { parseInviteToken } from '@/features/events/shared/invite';
import { actionSheet } from '@/stores/dialogStore';
import { useScanStore } from '@/stores/scanStore';
import { getSettings } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';

import { classifyQr } from './qrClassify';

/**
 * Acts on a scanned QR code from the camera. Returns false when nothing was
 * done, so the scanner can keep looking.
 */
export async function handleScannedQr(data: string): Promise<boolean> {
  // Event invitation: show it and let the person decide. Never joins by itself.
  const inviteToken = parseInviteToken(data);
  if (inviteToken) {
    router.replace({ pathname: '/events/join', params: { token: inviteToken } });
    return true;
  }
  const content = classifyQr(data, { defaultCountry: getSettings().defaultCountry });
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
