import { File } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Linking, Platform, Share } from 'react-native';

import { buildVCard, cardToVCardInput, vcardFileName } from '@/features/vcard/build';
import { areaDir, writeTextFile } from '@/services/files';
import type { DigitalCard } from '@/types/models';

import { cardDisplayName } from './model';
import { publicCardUrl, shareMessage } from './payload';

export { publicCardUrl, shareMessage, vcardQrPayload, VCARD_QR_MAX_BYTES, normalizeBaseUrl } from './payload';
export type { VCardQrPayload } from './payload';

/** True when this build has a public card site configured (EXPO_PUBLIC_CARD_BASE_URL). */
export const isCardSiteConfigured = publicCardUrl('x') !== null;

/** Opens the system share sheet with the card link (or the intro text if there is no link). */
export async function shareCardLink(card: DigitalCard): Promise<boolean> {
  const url = publicCardUrl(card.slug);
  const message = shareMessage(card, url);
  const res = await Share.share(
    Platform.OS === 'ios' && url ? { message: shareMessage(card, null), url } : { message },
    { dialogTitle: 'Share your card', subject: `${cardDisplayName(card)} — business card` },
  );
  return res.action === Share.sharedAction;
}

/**
 * Sends the card link through WhatsApp — the default way cards are exchanged
 * in India. Falls back to wa.me in the browser if the app is not installed.
 */
export async function shareViaWhatsApp(card: DigitalCard): Promise<void> {
  const text = encodeURIComponent(shareMessage(card, publicCardUrl(card.slug)));
  try {
    await Linking.openURL(`whatsapp://send?text=${text}`);
  } catch {
    await Linking.openURL(`https://wa.me/?text=${text}`);
  }
}

/** Writes the card's public vCard to a .vcf file and opens the share sheet. */
export async function shareVcfFile(card: DigitalCard): Promise<void> {
  const vcf = buildVCard(cardToVCardInput(card, true));
  const uri = writeTextFile('exports', vcardFileName(cardDisplayName(card)), vcf);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(uri, { mimeType: 'text/vcard', UTI: 'public.vcard', dialogTitle: 'Share contact file' });
}

/** Writes a QR PNG (base64 from react-native-svg's `toDataURL`) to the exports folder. */
export function writeQrPng(base64Png: string, name: string): string {
  const safe = vcardFileName(name || 'qr').replace(/\.vcf$/, '');
  const file = new File(areaDir('exports'), `${safe}-qr.png`);
  if (file.exists) file.delete();
  file.create();
  file.write(base64Png, { encoding: 'base64' });
  return file.uri;
}

/** Shares a PNG of the QR code (base64 from react-native-svg's `toDataURL`). */
export async function shareQrPng(base64Png: string, name: string): Promise<void> {
  const uri = writeQrPng(base64Png, name);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share QR code' });
}

export type GallerySaveResult = { ok: true } | { ok: false; reason: 'denied' | 'failed'; message: string };

/** Saves a QR PNG to the photo library. Asks for write-only photo access first. */
export async function saveQrPngToGallery(base64Png: string, name: string): Promise<GallerySaveResult> {
  try {
    const perm = await requestPermissionsAsync(true, ['photo']);
    if (!perm.granted) {
      return { ok: false, reason: 'denied', message: 'Photo access is off. Allow Event Card Scanner to save photos in Settings, then try again.' };
    }
    await Asset.create(writeQrPng(base64Png, name));
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed', message: 'Could not save the QR image to your gallery.' };
  }
}

/** Opens the share sheet for a plain link. */
export async function shareLink(url: string, title = 'Share link'): Promise<boolean> {
  const res = await Share.share(Platform.OS === 'ios' ? { url } : { message: url }, { dialogTitle: title });
  return res.action === Share.sharedAction;
}
