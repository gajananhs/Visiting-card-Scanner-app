import * as Contacts from 'expo-contacts';
import * as Sharing from 'expo-sharing';

import { buildVCard, contactToVCardInput, socialUrl, vcardFileName, websiteUrl } from '@/features/vcard';
import { displayName } from '@/lib/strings';
import { writeTextFile } from '@/services/files';
import type { Contact, ContactDraft, PhoneKind } from '@/types/models';

import { draftFromContact } from './draft';
import { EMAIL_KIND_LABELS, SOCIAL_KIND_LABELS } from './labels';

/** Writes the contact as a .vcf file and opens the system share sheet. */
export async function shareContactAsVCard(contact: Contact): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  const name = displayName(contact);
  const uri = writeTextFile('exports', vcardFileName(name), buildVCard(contactToVCardInput(draftFromContact(contact))));
  await Sharing.shareAsync(uri, { mimeType: 'text/vcard', UTI: 'public.vcard', dialogTitle: `Share ${name}` });
}

const DEVICE_PHONE_LABEL: Record<PhoneKind, string> = {
  mobile: 'mobile',
  work: 'work',
  office: 'work',
  home: 'home',
  fax: 'work fax',
  whatsapp: 'mobile',
  tollfree: 'other',
  other: 'other',
};

/** Maps a Tessera contact to the address-book record expected by expo-contacts. */
export function toDeviceRecord(d: ContactDraft): Contacts.CreateContactRecord {
  const a = d.address;
  const hasAddress = Boolean(a.street || a.city || a.state || a.postalCode || a.country);
  return {
    givenName: d.firstName || (d.lastName ? '' : d.fullName),
    familyName: d.lastName,
    prefix: d.prefix || undefined,
    company: d.company || undefined,
    department: d.department || undefined,
    jobTitle: d.jobTitle || undefined,
    note: [d.notes, ...d.customFields.map((f) => `${f.label}: ${f.value}`)].filter(Boolean).join('\n') || undefined,
    phones: d.phones.filter((p) => p.value).map((p) => ({ label: DEVICE_PHONE_LABEL[p.kind], number: p.e164 ?? p.value })),
    emails: d.emails.filter((e) => e.value).map((e) => ({ label: EMAIL_KIND_LABELS[e.kind].toLowerCase(), address: e.value })),
    urlAddresses: [
      ...d.websites.filter((w) => w.value).map((w) => ({ label: 'homepage', url: websiteUrl(w.value) })),
      ...d.socials
        .filter((s) => s.value)
        .map((s) => ({ label: SOCIAL_KIND_LABELS[s.kind], url: socialUrl(s.kind, s.value) })),
    ],
    addresses: hasAddress
      ? [{ label: 'work', street: a.street, city: a.city, state: a.state, postcode: a.postalCode, country: a.country }]
      : undefined,
  };
}

export type SaveToPhoneResult = 'saved' | 'cancelled' | 'denied';

/**
 * Opens the native "new contact" form pre-filled with this contact, so the
 * user confirms (and picks the account) before anything is written.
 */
export async function saveToPhoneContacts(contact: Contact): Promise<SaveToPhoneResult> {
  const perm = await Contacts.requestPermissionsAsync();
  if (!perm.granted) return 'denied';
  const created = await Contacts.Contact.presentCreateForm(toDeviceRecord(draftFromContact(contact)));
  return created ? 'saved' : 'cancelled';
}

