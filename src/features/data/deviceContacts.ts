import {
  Contact,
  ContactField,
  getPermissionsAsync,
  requestPermissionsAsync,
  type PartialContactDetails,
} from 'expo-contacts';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { Platform } from 'react-native';

import { emptyAddress, emptyDraft, hasMeaningfulContent, normalizeDraft } from '@/features/contacts/draft';
import { socialKindOfUrl } from '@/features/vcard';
import type { EmailKind, PhoneKind } from '@/types/models';

import type { ImportRecord } from './csv';

/**
 * Reads the phone's address book with the expo-contacts `Contact` class API
 * (the legacy function API throws in this SDK). Requires a development build
 * and the READ_CONTACTS permission / NSContactsUsageDescription.
 */

export type DeviceContactsPermission = 'granted' | 'limited' | 'denied' | 'undetermined';

export async function deviceContactsPermission(): Promise<DeviceContactsPermission> {
  if (Platform.OS === 'web') return 'denied';
  const res = await getPermissionsAsync();
  if (res.granted) return res.accessPrivileges === 'limited' ? 'limited' : 'granted';
  return res.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestDeviceContacts(): Promise<DeviceContactsPermission> {
  if (Platform.OS === 'web') return 'denied';
  const current = await getPermissionsAsync();
  if (current.granted) return current.accessPrivileges === 'limited' ? 'limited' : 'granted';
  if (!current.canAskAgain) return 'denied';
  const res = await requestPermissionsAsync();
  if (res.granted) return res.accessPrivileges === 'limited' ? 'limited' : 'granted';
  return 'denied';
}

const FIELDS = [
  ContactField.FULL_NAME,
  ContactField.GIVEN_NAME,
  ContactField.MIDDLE_NAME,
  ContactField.FAMILY_NAME,
  ContactField.PREFIX,
  ContactField.COMPANY,
  ContactField.DEPARTMENT,
  ContactField.JOB_TITLE,
  ContactField.NOTE,
  ContactField.EMAILS,
  ContactField.PHONES,
  ContactField.ADDRESSES,
  ContactField.URL_ADDRESSES,
  ContactField.SOCIAL_PROFILES,
] as const;

type DeviceDetails = PartialContactDetails<typeof FIELDS>;

function phoneKind(label: string | undefined): PhoneKind {
  const l = (label ?? '').toLowerCase();
  if (l.includes('fax')) return 'fax';
  if (l.includes('mobile') || l.includes('cell') || l.includes('iphone')) return 'mobile';
  if (l.includes('work') || l.includes('office') || l.includes('main')) return 'work';
  if (l.includes('home')) return 'home';
  return 'other';
}

function emailKind(label: string | undefined): EmailKind {
  const l = (label ?? '').toLowerCase();
  if (l.includes('work')) return 'work';
  if (l.includes('home') || l.includes('personal')) return 'personal';
  return 'other';
}

/** Strips iOS label wrappers such as "_$!<Mobile>!$_". */
const tidyLabel = (label: string | undefined) => (label ?? '').replace(/^_\$!<|>!\$_$/g, '');

export function deviceContactToRecord(c: DeviceDetails, defaultCountry: CountryCode): ImportRecord {
  const d = emptyDraft({ source: 'import_device' });
  d.prefix = c.prefix ?? '';
  d.firstName = [c.givenName, c.middleName].filter(Boolean).join(' ');
  d.lastName = c.familyName ?? '';
  d.fullName = c.fullName ?? [d.prefix, d.firstName, d.lastName].filter(Boolean).join(' ');
  d.company = c.company ?? '';
  d.department = c.department ?? '';
  d.jobTitle = c.jobTitle ?? '';
  d.notes = c.note ?? '';
  for (const p of c.phones ?? []) {
    if (!p.number) continue;
    let e164: string | undefined;
    try {
      const parsed = parsePhoneNumberFromString(p.number, defaultCountry);
      e164 = parsed?.isValid() ? parsed.number : undefined;
    } catch {
      e164 = undefined;
    }
    d.phones.push({ kind: phoneKind(tidyLabel(p.label)), value: p.number, e164 });
  }
  for (const e of c.emails ?? []) {
    if (e.address) d.emails.push({ kind: emailKind(tidyLabel(e.label)), value: e.address });
  }
  for (const u of c.urlAddresses ?? []) {
    if (!u.url) continue;
    const social = socialKindOfUrl(u.url);
    if (social) d.socials.push({ kind: social, value: u.url });
    else d.websites.push({ value: u.url });
  }
  for (const s of c.socialProfiles ?? []) {
    const value = s.url || s.username;
    if (!value) continue;
    const kind = socialKindOfUrl(value) ?? socialKindOfUrl(`${s.service ?? ''}.com`) ?? 'other';
    d.socials.push({ kind, value });
  }
  const a = c.addresses?.[0];
  d.address = a
    ? {
        street: a.street ?? '',
        city: a.city ?? '',
        state: a.region ?? a.state ?? '',
        postalCode: a.postcode ?? '',
        country: a.country ?? '',
      }
    : emptyAddress();
  return { draft: normalizeDraft(d), tags: [] };
}

/** Loads every device contact that has at least a name, company, phone or email. */
export async function loadDeviceContacts(defaultCountry: CountryCode): Promise<ImportRecord[]> {
  const all = await Contact.getAllDetails(FIELDS);
  return all
    .map((c) => deviceContactToRecord(c, defaultCountry))
    .filter((r) => hasMeaningfulContent(r.draft))
    .sort((a, b) => a.draft.fullName.localeCompare(b.draft.fullName));
}
