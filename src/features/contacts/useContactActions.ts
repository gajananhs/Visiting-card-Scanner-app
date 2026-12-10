import * as Clipboard from 'expo-clipboard';
import { useMemo } from 'react';

import { notesRepo } from '@/db';
import { haptics } from '@/lib/haptics';
import { actionSheet } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import type { Contact, PhoneEntry } from '@/types/models';

import { formatAddress } from './draft';
import { dialUrl, emailUrl, mapsUrl, mapsWebUrl, openExternal, webUrl, whatsappUrl } from './actions';
import { PHONE_KIND_LABELS } from './labels';
import { saveToPhoneContacts, shareContactAsVCard } from './share';

const CALLABLE = (p: PhoneEntry) => p.kind !== 'fax' && p.value.trim() !== '';

/** Phones most likely to be on WhatsApp first (WhatsApp-tagged, then mobiles). */
export function whatsappCandidates(phones: PhoneEntry[]): PhoneEntry[] {
  const rank = (p: PhoneEntry) => (p.kind === 'whatsapp' ? 0 : p.kind === 'mobile' ? 1 : 2);
  return phones.filter(CALLABLE).sort((a, b) => rank(a) - rank(b));
}

async function pickPhone(title: string, phones: PhoneEntry[]): Promise<PhoneEntry | null> {
  if (phones.length <= 1) return phones[0] ?? null;
  const idx = await actionSheet({
    title,
    options: phones.map((p, i) => ({ label: p.value, value: String(i), description: PHONE_KIND_LABELS[p.kind] })),
  });
  return idx === null ? null : (phones[Number(idx)] ?? null);
}

/**
 * Quick actions for a contact profile. Each action that reaches out to the
 * person is recorded in the interaction timeline.
 */
export function useContactActions(contact: Contact | null | undefined) {
  const country = useSettingsStore((s) => s.defaultCountry);

  return useMemo(() => {
    const c = contact;
    const phones = c ? c.phones.filter(CALLABLE) : [];
    const waPhones = c ? whatsappCandidates(c.phones) : [];
    const emails = c ? c.emails.filter((e) => e.value.trim()) : [];
    const websites = c ? c.websites.filter((w) => w.value.trim()) : [];
    const address = c ? formatAddress(c.address) : '';

    const log = (type: 'call' | 'whatsapp' | 'email' | 'shared', summary: string) => {
      if (c) void notesRepo.logInteraction(c.id, type, summary).catch(() => {});
    };

    return {
      can: {
        call: phones.length > 0,
        whatsapp: waPhones.length > 0,
        email: emails.length > 0,
        website: websites.length > 0,
        map: address.trim().length > 0,
      },

      async call(phone?: PhoneEntry) {
        const p = phone ?? (await pickPhone('Call', phones));
        if (!p) return;
        if (await openExternal(dialUrl(p, country))) log('call', `Opened the dialer for ${p.value}`);
        else toast.error('This device cannot make calls');
      },

      async whatsapp(phone?: PhoneEntry) {
        const p = phone ?? (await pickPhone('WhatsApp', waPhones));
        if (!p) return;
        if (await openExternal(whatsappUrl(p, country))) log('whatsapp', `Opened WhatsApp chat with ${p.value}`);
        else toast.error('Could not open WhatsApp');
      },

      async email(address?: string) {
        let to = address;
        if (!to) {
          if (emails.length > 1) {
            to =
              (await actionSheet({ title: 'Email', options: emails.map((e) => ({ label: e.value, value: e.value })) })) ??
              undefined;
          } else {
            to = emails[0]?.value;
          }
        }
        if (!to) return;
        if (await openExternal(emailUrl(to))) log('email', `Opened an email to ${to}`);
        else toast.error('No email app is set up on this device');
      },

      async website(url?: string) {
        let target = url;
        if (!target) {
          if (websites.length > 1) {
            target =
              (await actionSheet({ title: 'Open website', options: websites.map((w) => ({ label: w.value, value: w.value })) })) ??
              undefined;
          } else {
            target = websites[0]?.value;
          }
        }
        if (target && !(await openExternal(webUrl(target)))) toast.error('Could not open the link');
      },

      async map() {
        if (!address.trim()) return;
        if (!(await openExternal(mapsUrl(address), mapsWebUrl(address)))) toast.error('Could not open maps');
      },

      async share() {
        if (!c) return;
        try {
          await shareContactAsVCard(c);
          log('shared', 'Shared contact card');
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Could not share');
        }
      },

      async saveToPhone() {
        if (!c) return;
        try {
          const res = await saveToPhoneContacts(c);
          if (res === 'saved') toast.success('Saved to your phone contacts');
          if (res === 'denied') toast.error('Contacts access is off. Enable it in Settings.');
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Could not open the contacts form');
        }
      },

      async copy(value: string, label = 'Copied') {
        await Clipboard.setStringAsync(value);
        haptics.selection();
        toast.show(label);
      },
    };
  }, [contact, country]);
}

export type ContactActions = ReturnType<typeof useContactActions>;
