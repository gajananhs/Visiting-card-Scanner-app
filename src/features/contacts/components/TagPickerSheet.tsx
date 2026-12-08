import { Check, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet, Button, Chip, Text, TextField } from '@/components/ui';
import { tagsRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { toast } from '@/stores/toastStore';

export interface TagPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  selectedIds: string[];
  /** Called with the final selection when the user taps Done. */
  onDone: (tagIds: string[]) => void | Promise<void>;
}

/** Toggle existing tags or create a new one inline. */
export function TagPickerSheet({ visible, onClose, selectedIds, onDone }: TagPickerSheetProps) {
  const { data: tags = [] } = useLiveQuery(() => tagsRepo.listTags(), [], ['tags']);
  const [selected, setSelected] = useState<string[]>(selectedIds);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset the working selection each time the sheet opens.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setSelected(selectedIds);
      setName('');
    }
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const create = async () => {
    const n = name.trim();
    if (!n) return;
    try {
      const tag = await tagsRepo.ensureTag(n);
      setSelected((s) => (s.includes(tag.id) ? s : [...s, tag.id]));
      setName('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create tag');
    }
  };

  const done = async () => {
    setSaving(true);
    try {
      await onDone(selected);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Tags" subtitle="Group contacts by lead source, industry or event.">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {tags.length ? (
          <View style={styles.chips}>
            {tags.map((t) => {
              const on = selected.includes(t.id);
              return (
                <Chip
                  key={t.id}
                  label={t.name}
                  dotColor={on ? undefined : t.color}
                  icon={on ? Check : undefined}
                  selected={on}
                  onPress={() => toggle(t.id)}
                />
              );
            })}
          </View>
        ) : (
          <Text variant="subhead" color="textSecondary">
            No tags yet — create your first one below.
          </Text>
        )}
        <View style={styles.createRow}>
          <TextField
            value={name}
            onChangeText={setName}
            placeholder="New tag, e.g. Hot lead"
            dense
            containerStyle={styles.flex}
            returnKeyType="done"
            onSubmitEditing={create}
            autoCapitalize="sentences"
          />
          <Button label="Add" icon={Plus} variant="secondary" size="md" onPress={create} disabled={!name.trim()} />
        </View>
        <Button label="Done" onPress={done} loading={saving} fullWidth size="lg" />
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18, paddingBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  createRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
