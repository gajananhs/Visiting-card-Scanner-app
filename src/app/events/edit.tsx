import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { Building, MapPin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { Button, Chip, GroupLabel, ListGroup, Screen, ScreenHeader, Text, TextField, ToggleRow } from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { eventsRepo } from '@/db';
import { dateOnlyIso } from '@/features/events/format';
import { DateTimeField } from '@/features/reminders/components/DateTimeField';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { toDate } from '@/lib/dates';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';

const schema = z
  .object({
    name: z.string().trim().min(1, 'Give the event a name').max(120, 'Keep it under 120 characters'),
    location: z.string().max(160),
    exhibition: z.string().max(160),
    category: z.string().trim().max(60),
    description: z.string().max(4000),
    notes: z.string().max(4000),
    startsOn: z.date().nullable(),
    endsOn: z.date().nullable(),
  })
  .refine((v) => !v.startsOn || !v.endsOn || v.endsOn.getTime() >= v.startsOn.getTime() - 12 * 3600_000, {
    message: 'The end date is before the start date',
    path: ['endsOn'],
  });
type FormValues = z.infer<typeof schema>;

const SUGGESTED_CATEGORIES = ['Trade show', 'Exhibition', 'Conference', 'Meetup', 'Seminar', 'Client visit'];

export default function EditEventScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const editingId = typeof params.id === 'string' ? params.id : undefined;
  const setSetting = useSettingsStore((s) => s.set);
  const [activate, setActivate] = useState(!editingId);
  const [loaded, setLoaded] = useState(!editingId);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      location: '',
      exhibition: '',
      category: '',
      description: '',
      notes: '',
      startsOn: new Date(),
      endsOn: null,
    },
  });

  const category = useWatch({ control, name: 'category' });
  const { data: usedCategories = [] } = useLiveQuery(() => eventsRepo.listEventCategories(), [], ['networking_events']);
  const categories = [...new Set([...usedCategories, ...SUGGESTED_CATEGORIES])].slice(0, 12);

  useEffect(() => {
    if (!editingId) return;
    void eventsRepo.getEvent(editingId).then((e) => {
      if (!e) {
        toast.error('This event no longer exists');
        goBack('/events');
        return;
      }
      reset({
        name: e.name,
        location: e.location,
        exhibition: e.exhibition,
        category: e.category,
        description: e.description,
        notes: e.notes,
        startsOn: toDate(e.startsOn),
        endsOn: toDate(e.endsOn),
      });
      setLoaded(true);
    });
  }, [editingId, reset]);

  const onSubmit = handleSubmit(async (v) => {
    const input = {
      name: v.name,
      location: v.location,
      exhibition: v.exhibition,
      category: v.category,
      description: v.description,
      notes: v.notes,
      startsOn: dateOnlyIso(v.startsOn),
      endsOn: dateOnlyIso(v.endsOn),
    };
    try {
      if (editingId) {
        await eventsRepo.updateEvent(editingId, input);
        toast.success('Event updated');
        goBack('/events');
      } else {
        const id = await eventsRepo.createEvent(input);
        if (activate) setSetting('activeEventId', id);
        haptics.success();
        toast.success(activate ? 'Event created — event mode is on' : 'Event created');
        router.replace({ pathname: '/events/[id]', params: { id } });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the event');
    }
  });

  return (
    <Screen
      keyboard
      edges={[]}
      header={<ScreenHeader title={editingId ? 'Edit event' : 'New event'} back="close" />}
      footer={
        <Button
          label={editingId ? 'Save changes' : 'Create event'}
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
          name="name"
          render={({ field }) => (
            <TextField
              label="Event name"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              placeholder="e.g. Bengaluru Tech Summit 2026"
              autoFocus={!editingId}
              autoCapitalize="words"
              error={errors.name?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="location"
          render={({ field }) => (
            <TextField
              label="Location"
              icon={MapPin}
              value={field.value}
              onChangeText={field.onChange}
              placeholder="Venue or city"
              autoCapitalize="words"
            />
          )}
        />
        <Controller
          control={control}
          name="exhibition"
          render={({ field }) => (
            <TextField
              label="Exhibition or conference"
              icon={Building}
              value={field.value}
              onChangeText={field.onChange}
              placeholder="e.g. IMTEX 2026, Hall 3"
              autoCapitalize="words"
            />
          )}
        />
        <View>
          <GroupLabel title="Category" />
          <View style={styles.chips}>
            {categories.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={category.toLowerCase() === c.toLowerCase()}
                onPress={() => setValue('category', category.toLowerCase() === c.toLowerCase() ? '' : c)}
              />
            ))}
          </View>
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <TextField value={field.value} onChangeText={field.onChange} placeholder="Or type your own" autoCapitalize="sentences" />
            )}
          />
        </View>
        <View style={styles.dates}>
          <Controller
            control={control}
            name="startsOn"
            render={({ field }) => (
              <DateTimeField label="Starts" mode="date" value={field.value} onChange={field.onChange} clearable />
            )}
          />
          <Controller
            control={control}
            name="endsOn"
            render={({ field }) => (
              <View>
                <DateTimeField label="Ends" mode="date" value={field.value} onChange={field.onChange} clearable placeholder="Same day" />
                {errors.endsOn?.message ? (
                  <Text variant="caption" color="danger" style={styles.error}>
                    {errors.endsOn.message}
                  </Text>
                ) : null}
              </View>
            )}
          />
        </View>
        <Controller
          control={control}
          name="description"
          render={({ field }) => (
            <TextField
              label="Description"
              value={field.value}
              onChangeText={field.onChange}
              multiline
              placeholder="What the event is about"
            />
          )}
        />
        <Controller
          control={control}
          name="notes"
          render={({ field }) => (
            <TextField
              label="Personal notes"
              value={field.value}
              onChangeText={field.onChange}
              multiline
              placeholder="Booth number, goals, who to meet…"
            />
          )}
        />
        {!editingId ? (
          <ListGroup>
            <ToggleRow
              title="Turn on event mode"
              subtitle="Cards you scan next are added to this event automatically"
              value={activate}
              onValueChange={setActivate}
            />
          </ListGroup>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20, paddingTop: 8 },
  dates: { gap: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  error: { marginTop: 6, paddingHorizontal: 2 },
});
