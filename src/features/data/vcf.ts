import type { CountryCode } from 'libphonenumber-js';

import { hasMeaningfulContent } from '@/features/contacts/draft';
import { buildVCard, contactToVCardInput, parseVCard, splitVCards } from '@/features/vcard';
import type { Contact } from '@/types/models';

import type { ImportRecord } from './csv';

/** One .vcf file holding every contact (accepted by iOS, Android, Outlook and Google). */
export function exportContactsVcf(contacts: Contact[]): string {
  return contacts.map((c) => buildVCard(contactToVCardInput(c))).join('');
}

/** Parses a .vcf file that may contain one or many contacts. */
export function importVcfText(text: string, defaultCountry: CountryCode = 'IN'): ImportRecord[] {
  const out: ImportRecord[] = [];
  for (const chunk of splitVCards(text)) {
    const draft = parseVCard(chunk, defaultCountry);
    if (draft && hasMeaningfulContent(draft)) out.push({ draft: { ...draft, source: 'import_csv' }, tags: [] });
  }
  return out;
}
