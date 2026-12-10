import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Screen, ScreenHeader, Text, ToggleRow } from '@/components/ui';
import { contactsRepo, eventsRepo, notesRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { emptyDraft } from '@/features/contacts/draft';
import { ContactDraftEditor } from '@/features/contacts/components/ContactDraftEditor';
import { isDirty, MODAL_EDGES, prepareDraft } from '@/features/contacts/hooks';
import type { ContactDraftErrors } from '@/features/contacts/validation';
import { findDuplicates, isStrongMatch } from '@/features/duplicates';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import type { ContactDraft, ContactSource } from '@/types/models';

function parsePrefill(raw: string | undefined): Partial<ContactDraft> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' ? (v as Partial<ContactDraft>) : {};
  } catch {
    return {};
  }
}

const SOURCE_SUMMARY: Partial<Record<ContactSource, string>> = {
  manual: 'Added manually',
  qr: 'Added from a QR code',
  import_device: 'Imported from phone contacts',
  import_csv: 'Imported from a CSV file',
};

export default function NewContactScreen() {
  const params = useLocalSearchParams<{ prefill?: string; eventId?: string }>();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  // Opened from an event screen, or while event mode is on: offer to add the visitor there.
  const eventId = params.eventId ?? activeEventId;
  const { data: event } = useLiveQuery(
    () => (eventId ? eventsRepo.getEvent(eventId) : Promise.resolve(null)),
    [eventId],
    ['networking_events'],
  );
  const [addToEvent, setAddToEvent] = useState(true);
  const initial = useMemo(() => {
    const prefill = parsePrefill(params.prefill);
    return emptyDraft({
      phones: [{ kind: 'mobile', value: '' }],
      emails: [{ kind: 'work', value: '' }],
      ...prefill,
      source: prefill.source ?? 'manual',
    });
  }, [params.prefill]);

  const [draft, setDraft] = useState<ContactDraft>(initial);
  const [errors, setErrors] = useState<ContactDraftErrors>({});
  const [saving, setSaving] = useState(false);
  const fromQr = initial.source === 'qr';

  const update = (patch: Partial<ContactDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (Object.keys(errors).length) setErrors({});
  };

  const close = async () => {
    if (isDirty(draft, initial)) {
      const discard = await confirm({
        title: 'Discard this contact?',
        message: 'What you typed will be lost.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        destructive: true,
      });
      if (!discard) return;
    }
    router.back();
  };

  const create = async (d: ContactDraft) => {
    const created = await contactsRepo.createContact(d);
    await notesRepo.logInteraction(created.id, 'created', SOURCE_SUMMARY[d.source] ?? 'Contact added');
    if (event && addToEvent) await eventsRepo.addContactToEvent(event.id, created.id);
    return created;
  };

  const save = async () => {
    const { draft: clean, ok, errors: errs } = prepareDraft(draft);
    if (!ok) {
      setErrors(errs);
      haptics.error();
      toast.error(errs.fullName ?? 'Please fix the highlighted fields');
      return;
    }
    setSaving(true);
    try {
      const strong = findDuplicates(clean, await contactsRepo.allContacts()).filter(isStrongMatch)[0];
      if (strong) {
        const name = displayName(strong.contact);
        const choice = await actionSheet({
          title: 'This contact may already exist',
          message: `${name}${strong.contact.company ? ` · ${strong.contact.company}` : ''} has the same ${
            strong.reasons.includes('phone') ? 'phone number' : strong.reasons.includes('email') ? 'email' : 'name and company'
          }.`,
          options: [
            { label: `Merge into ${name}`, value: 'merge', description: 'Review differences, keep one contact' },
            { label: `Open ${name}`, value: 'open', description: 'Discard this draft' },
            { label: 'Save as a new contact', value: 'new' },
          ],
        });
        if (!choice) return;
        if (choice === 'open') {
          router.replace({ pathname: '/contact/[id]', params: { id: strong.contact.id } });
          return;
        }
        if (choice === 'merge') {
          const created = await create(clean);
          router.replace({ pathname: '/contact/merge', params: { primary: strong.contact.id, secondary: created.id } });
          return;
        }
      }
      const created = await create(clean);
      haptics.success();
      toast.success(`${displayName(created)} saved`);
      router.replace({ pathname: '/contact/[id]', params: { id: created.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the contact');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      edges={MODAL_EDGES}
      keyboard
      header={<ScreenHeader title="New contact" back="close" onBack={close} />}
      footer={<Button label="Save contact" onPress={save} loading={saving} fullWidth size="lg" />}
    >
      {fromQr ? (
        <View style={styles.banner}>
          <Text variant="footnote" color="textSecondary">
            Details read from a QR code. Check them before saving.
          </Text>
        </View>
      ) : null}
      {event ? (
        <Card style={styles.event}>
          <ToggleRow
            title={`Add to ${event.name}`}
            subtitle="Counts as a visitor captured at this event"
            value={addToEvent}
            onValueChange={setAddToEvent}
          />
        </Card>
      ) : null}
      <ContactDraftEditor value={draft} onChange={update} errors={errors} autoFocusName={!fromQr && !draft.fullName} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { paddingBottom: 16 },
  event: { marginBottom: 16, paddingVertical: 0 },
});
