import { useLocalSearchParams } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, EmptyState, Screen, ScreenHeader, Text, TextField } from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { sharedContactsRepo } from '@/db';
import type { SharedContact } from '@/features/events/shared/types';
import { LEAD_STATUSES, LEAD_STATUS_LABELS } from '@/features/leads/status';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toastStore';
import type { EmailEntry, LeadStatus, PhoneEntry, WebsiteEntry } from '@/types/models';

const lines = (text: string) =>
  text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

/**
 * The member who shared a card edits what everyone in the event sees. Only
 * their own shared cards are stored on this phone, so another member's card
 * can never be opened here; the server refuses edits from anyone else too.
 */
export default function EditSharedContactScreen() {
  const { id, eventId } = useLocalSearchParams<{ id: string; eventId: string }>();
  const [contact, setContact] = useState<SharedContact | null | undefined>(undefined);
  const [form, setForm] = useState({
    fullName: '',
    jobTitle: '',
    department: '',
    company: '',
    phones: '',
    emails: '',
    websites: '',
    street: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
  });
  const [leadStatus, setLeadStatus] = useState<LeadStatus>('new');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void sharedContactsRepo.getOwnShared(id).then((c) => {
      setContact(c && !c.deletedAt ? c : null);
      if (!c) return;
      setForm({
        fullName: c.fullName,
        jobTitle: c.jobTitle,
        department: c.department,
        company: c.company,
        phones: c.phones.map((p) => p.value).join('\n'),
        emails: c.emails.map((e) => e.value).join('\n'),
        websites: c.websites.map((w) => w.value).join('\n'),
        street: c.address.street,
        city: c.address.city,
        state: c.address.state,
        postalCode: c.address.postalCode,
        country: c.address.country,
      });
      setLeadStatus(c.leadStatus);
    });
  }, [id]);

  if (contact === null) {
    return (
      <Screen header={<ScreenHeader variant="inline" back="close" title="Edit shared card" />}>
        <EmptyState icon={Lock} title="You can't edit this card" message="Only the member who shared a card can change its details." />
      </Screen>
    );
  }

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!contact) return;
    if (!form.fullName.trim() && !form.company.trim()) {
      toast.error('Enter a name or a company.');
      return;
    }
    setSaving(true);
    try {
      // Keep the kind of entries that are unchanged; new lines get a neutral kind.
      const phones: PhoneEntry[] = lines(form.phones).map(
        (value) => contact.phones.find((p) => p.value === value) ?? { kind: 'mobile', value },
      );
      const emails: EmailEntry[] = lines(form.emails).map(
        (value) => contact.emails.find((e) => e.value === value) ?? { kind: 'work', value },
      );
      const websites: WebsiteEntry[] = lines(form.websites).map((value) => ({ value }));
      await sharedContactsRepo.updateShared(contact.id, {
        fullName: form.fullName,
        jobTitle: form.jobTitle,
        department: form.department,
        company: form.company,
        phones,
        emails,
        websites,
        address: { street: form.street, city: form.city, state: form.state, postalCode: form.postalCode, country: form.country },
        leadStatus,
      });
      haptics.success();
      toast.success('Shared details updated');
      goBack(`/events/shared/contact/${id}?eventId=${eventId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
      setSaving(false);
    }
  };

  return (
    <Screen
      header={<ScreenHeader variant="inline" back="close" title="Edit shared card" />}
      keyboard
      footer={<Button label="Save changes" variant="accent" size="lg" fullWidth loading={saving} onPress={() => void save()} />}
    >
      <View style={styles.body}>
        <Text variant="footnote" color="textSecondary">
          Everyone in the event sees these details. Your private contact is not changed.
        </Text>
        <TextField label="Name" value={form.fullName} onChangeText={set('fullName')} maxLength={200} />
        <TextField label="Designation" value={form.jobTitle} onChangeText={set('jobTitle')} maxLength={200} />
        <TextField label="Department" value={form.department} onChangeText={set('department')} maxLength={200} />
        <TextField label="Company" value={form.company} onChangeText={set('company')} maxLength={200} />
        <TextField label="Phone numbers" helper="One per line" value={form.phones} onChangeText={set('phones')} multiline keyboardType="phone-pad" />
        <TextField label="Email addresses" helper="One per line" value={form.emails} onChangeText={set('emails')} multiline autoCapitalize="none" keyboardType="email-address" />
        <TextField label="Websites" helper="One per line" value={form.websites} onChangeText={set('websites')} multiline autoCapitalize="none" />
        <TextField label="Street" value={form.street} onChangeText={set('street')} multiline maxLength={500} />
        <View style={styles.row}>
          <TextField label="City" value={form.city} onChangeText={set('city')} containerStyle={styles.flex} maxLength={120} />
          <TextField label="State" value={form.state} onChangeText={set('state')} containerStyle={styles.flex} maxLength={120} />
        </View>
        <View style={styles.row}>
          <TextField label="Postal code" value={form.postalCode} onChangeText={set('postalCode')} containerStyle={styles.flex} maxLength={32} />
          <TextField label="Country" value={form.country} onChangeText={set('country')} containerStyle={styles.flex} maxLength={120} />
        </View>
        <Text variant="footnote" weight="semibold">
          Lead status
        </Text>
        <View style={styles.chips}>
          {LEAD_STATUSES.map((s) => (
            <Chip key={s} label={LEAD_STATUS_LABELS[s]} selected={leadStatus === s} onPress={() => setLeadStatus(s)} size="sm" />
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12, paddingBottom: 12 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
