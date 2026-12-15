import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams } from 'expo-router';
import { Trash2, UserRound, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import {
  Avatar,
  Button,
  Chip,
  GroupLabel,
  IconButton,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  Text,
  TextField,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { contactsRepo, remindersRepo } from '@/db';
import { ContactPickerSheet } from '@/features/reminders/components/ContactPickerSheet';
import { DateTimeField } from '@/features/reminders/components/DateTimeField';
import { quickDueOptions } from '@/features/reminders/grouping';
import { RECURRENCE_LABELS, RECURRENCES } from '@/features/reminders/recurrence';
import { createFollowUp, editFollowUp, removeFollowUp } from '@/features/reminders/service';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const schema = z.object({
  title: z.string().trim().min(1, 'Give the follow-up a short title').max(140, 'Keep it under 140 characters'),
  notes: z.string().max(2000),
  dueAt: z.date({ message: 'Pick a date and time' }),
  contactId: z.string().nullable(),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']),
});
type FormValues = z.infer<typeof schema>;

export default function EditReminderScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string; contactId?: string }>();
  const editingId = typeof params.id === 'string' ? params.id : undefined;
  const reminderHour = useSettingsStore((s) => s.reminderHour);
  const [openedAt] = useState(() => Date.now());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loaded, setLoaded] = useState(!editingId);
  const quick = quickDueOptions(reminderHour);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      notes: '',
      dueAt: quick.find((q) => q.key === 'tomorrow')?.date ?? new Date(),
      contactId: typeof params.contactId === 'string' ? params.contactId : null,
      recurrence: 'none',
    },
  });

  const contactId = useWatch({ control, name: 'contactId' });
  const dueAt = useWatch({ control, name: 'dueAt' });
  const recurrence = useWatch({ control, name: 'recurrence' });

  useEffect(() => {
    if (!editingId) return;
    void remindersRepo.getReminder(editingId).then((r) => {
      if (!r) {
        toast.error('This follow-up no longer exists');
        goBack('/reminders');
        return;
      }
      reset({ title: r.title, notes: r.notes, dueAt: new Date(r.dueAt), contactId: r.contactId, recurrence: r.recurrence });
      setLoaded(true);
    });
  }, [editingId, reset]);

  const { data: linkedContact } = useLiveQuery(
    () => (contactId ? contactsRepo.getContact(contactId) : Promise.resolve(null)),
    [contactId],
    ['contacts'],
  );
  const contactName = linkedContact ? displayName(linkedContact) : null;
  const contactThumb = linkedContact?.avatarUri ?? null;

  // Pre-fill a sensible title for new reminders about a contact.
  useEffect(() => {
    if (!editingId && contactName && !getValues('title')) setValue('title', `Follow up with ${contactName}`);
  }, [contactName, editingId, setValue, getValues]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (editingId) {
        await editFollowUp(editingId, {
          title: values.title,
          notes: values.notes,
          dueAt: values.dueAt,
          recurrence: values.recurrence,
        });
        toast.success('Follow-up updated');
      } else {
        const { notified } = await createFollowUp({
          contactId: values.contactId,
          title: values.title,
          notes: values.notes,
          dueAt: values.dueAt,
          recurrence: values.recurrence,
        });
        toast.success(notified ? 'Follow-up scheduled' : 'Follow-up saved (notifications are off)');
      }
      haptics.success();
      goBack('/reminders');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the follow-up');
    }
  });

  const onDelete = async () => {
    if (!editingId) return;
    if (!(await confirm({ title: 'Delete this follow-up?', confirmLabel: 'Delete', destructive: true }))) return;
    await removeFollowUp(editingId);
    toast.show('Follow-up deleted');
    goBack('/reminders');
  };

  const pastDue = dueAt && dueAt.getTime() < openedAt;

  return (
    <Screen
      keyboard
      edges={[]}
      header={
        <ScreenHeader
          title={editingId ? 'Edit follow-up' : 'New follow-up'}
          back="close"
          right={
            editingId ? (
              <IconButton icon={Trash2} accessibilityLabel="Delete follow-up" onPress={() => void onDelete()} iconColor={theme.colors.danger} />
            ) : undefined
          }
        />
      }
      footer={
        <Button
          label={editingId ? 'Save changes' : 'Schedule follow-up'}
          onPress={() => void onSubmit()}
          loading={isSubmitting}
          disabled={!loaded}
          fullWidth
          size="lg"
        />
      }
    >
      <View style={styles.form}>
        <Controller
          control={control}
          name="title"
          render={({ field }) => (
            <TextField
              label="What do you need to do?"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              placeholder="e.g. Send the proposal"
              autoFocus={!editingId && !params.contactId}
              error={errors.title?.message}
              returnKeyType="done"
            />
          )}
        />

        <View>
          <GroupLabel title="When" />
          <View style={styles.chips}>
            {quick.map((q) => (
              <Chip
                key={q.key}
                label={q.label}
                selected={dueAt?.getTime() === q.date.getTime()}
                onPress={() => setValue('dueAt', q.date, { shouldValidate: true })}
              />
            ))}
          </View>
          <Controller
            control={control}
            name="dueAt"
            render={({ field }) => (
              <DateTimeField
                label="Date & time"
                value={field.value}
                onChange={(d) => d && field.onChange(d)}
                minimumDate={new Date()}
              />
            )}
          />
          {pastDue ? (
            <Text variant="caption" color="warning" style={styles.warning}>
              This time is in the past — you will not get a notification.
            </Text>
          ) : null}
        </View>

        <View>
          <GroupLabel title="Repeat" />
          <View style={styles.chips}>
            {RECURRENCES.map((r) => (
              <Chip
                key={r}
                label={RECURRENCE_LABELS[r]}
                selected={recurrence === r}
                onPress={() => setValue('recurrence', r)}
              />
            ))}
          </View>
          {recurrence !== 'none' ? (
            <Text variant="caption" color="textSecondary" style={styles.warning}>
              When you mark it done, the next one is scheduled automatically.
            </Text>
          ) : null}
        </View>

        <View>
          <GroupLabel title="Contact" />
          <ListGroup>
            {contactId && contactName ? (
              <ListRow
                title={contactName}
                subtitle="Tap to change"
                leading={<Avatar name={contactName} uri={contactThumb} size={34} />}
                onPress={editingId ? undefined : () => setPickerOpen(true)}
                trailing={
                  editingId ? undefined : (
                    <IconButton
                      icon={X}
                      size={32}
                      accessibilityLabel="Remove contact"
                      onPress={() => setValue('contactId', null)}
                    />
                  )
                }
              />
            ) : (
              <ListRow
                title="Link a contact"
                subtitle="Optional"
                icon={UserRound}
                chevron
                onPress={() => setPickerOpen(true)}
              />
            )}
          </ListGroup>
        </View>

        <Controller
          control={control}
          name="notes"
          render={({ field }) => (
            <TextField
              label="Notes"
              value={field.value}
              onChangeText={field.onChange}
              multiline
              placeholder="Anything to remember for this follow-up"
            />
          )}
        />
      </View>

      <ContactPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(c) => setValue('contactId', c.id)}
        selectedIds={contactId ? [contactId] : []}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 22, paddingTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  warning: { marginTop: 6, paddingHorizontal: 2 },
});
