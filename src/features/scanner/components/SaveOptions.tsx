import { CalendarDays, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, GroupLabel, SegmentedControl, Text, TextField } from '@/components/ui';
import { eventsRepo, tagsRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { actionSheet } from '@/stores/dialogStore';
import { useTheme } from '@/theme';
import type { LeadRating } from '@/types/models';

export const FOLLOW_UP_OPTIONS: { label: string; days: number | null }[] = [
  { label: 'No reminder', days: null },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
];

export interface SaveOptionsValue {
  tagIds: string[];
  eventId: string | null;
  leadRating: LeadRating | null;
  followUpInDays: number | null;
}

/** Tags, event, lead rating and follow-up chosen while reviewing a scan. */
export function SaveOptions({ value, onChange }: { value: SaveOptionsValue; onChange: (v: Partial<SaveOptionsValue>) => void }) {
  const theme = useTheme();
  const { data: tags, refresh: refreshTags } = useLiveQuery(() => tagsRepo.listTags(), [], ['tags']);
  const { data: events } = useLiveQuery(() => eventsRepo.listEvents(), [], ['networking_events']);
  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const event = events?.find((e) => e.id === value.eventId) ?? null;

  const toggleTag = (id: string) =>
    onChange({ tagIds: value.tagIds.includes(id) ? value.tagIds.filter((t) => t !== id) : [...value.tagIds, id] });

  const createTag = async () => {
    const name = newTag.trim();
    if (!name) return setAddingTag(false);
    const tag = await tagsRepo.ensureTag(name);
    setNewTag('');
    setAddingTag(false);
    await refreshTags();
    if (!value.tagIds.includes(tag.id)) onChange({ tagIds: [...value.tagIds, tag.id] });
  };

  const pickEvent = async () => {
    const choice = await actionSheet({
      title: 'Add to event',
      options: (events ?? []).map((e) => ({ label: e.name, value: e.id, description: e.location || undefined })),
    });
    if (choice) onChange({ eventId: choice });
  };

  return (
    <View style={styles.root}>
      <View style={styles.block}>
        <GroupLabel title="Tags" />
        <View style={styles.wrap}>
          {(tags ?? []).map((t) => (
            <Chip key={t.id} label={t.name} dotColor={t.color} selected={value.tagIds.includes(t.id)} onPress={() => toggleTag(t.id)} />
          ))}
          {addingTag ? null : <Chip label="New tag" icon={Plus} onPress={() => setAddingTag(true)} />}
        </View>
        {addingTag ? (
          <TextField
            value={newTag}
            onChangeText={setNewTag}
            placeholder="Tag name, e.g. Vendor"
            autoFocus
            dense
            returnKeyType="done"
            onSubmitEditing={() => void createTag()}
            onBlur={() => void createTag()}
          />
        ) : null}
      </View>

      <View style={styles.block}>
        <GroupLabel title="Event" />
        {event ? (
          <View style={[styles.event, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radii.md }]}>
            <CalendarDays size={16} color={theme.colors.accent} />
            <Text variant="subhead" weight="semibold" style={styles.flex} numberOfLines={1}>
              {event.name}
            </Text>
            <Chip label="Remove" size="sm" trailingIcon={X} onPress={() => onChange({ eventId: null })} />
          </View>
        ) : events && events.length ? (
          <View style={styles.wrap}>
            <Chip label="Add to an event" icon={CalendarDays} onPress={() => void pickEvent()} />
          </View>
        ) : (
          <Text variant="footnote" color="textTertiary">
            Create an event from Home to group cards you collect there.
          </Text>
        )}
      </View>

      <View style={styles.block}>
        <GroupLabel title="Lead" />
        <SegmentedControl
          options={[
            { label: 'None', value: 'none' },
            { label: 'Hot', value: 'hot' },
            { label: 'Warm', value: 'warm' },
            { label: 'Cold', value: 'cold' },
          ]}
          value={value.leadRating ?? 'none'}
          onChange={(v) => onChange({ leadRating: v === 'none' ? null : (v as LeadRating) })}
        />
      </View>

      <View style={styles.block}>
        <GroupLabel title="Follow up" />
        <View style={styles.wrap}>
          {FOLLOW_UP_OPTIONS.map((o) => (
            <Chip
              key={o.label}
              label={o.label}
              selected={value.followUpInDays === o.days}
              onPress={() => onChange({ followUpInDays: o.days })}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 22 },
  block: { gap: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  event: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  flex: { flex: 1 },
});
