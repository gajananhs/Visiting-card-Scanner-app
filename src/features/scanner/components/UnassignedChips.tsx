import { Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Chip, Text } from '@/components/ui';
import { actionSheet } from '@/stores/dialogStore';

import { ASSIGN_OPTIONS, suggestTarget, type AssignTarget } from '../assign';

/**
 * OCR lines the parser couldn't place. Tapping one asks where it belongs —
 * nothing uncertain is added to the contact silently.
 */
export function UnassignedChips({
  items,
  onAssign,
  onDismiss,
}: {
  items: string[];
  onAssign: (text: string, target: AssignTarget) => void;
  onDismiss: (text: string) => void;
}) {
  if (!items.length) return null;

  const choose = async (text: string) => {
    const suggested = suggestTarget(text);
    const options = [...ASSIGN_OPTIONS].sort((a, b) => Number(b.value === suggested) - Number(a.value === suggested));
    const choice = await actionSheet({
      title: 'Where does this belong?',
      message: text,
      options: [
        ...options.map((o) => ({ label: o.label, value: o.value, description: o.value === suggested ? 'Suggested' : undefined })),
        { label: 'Ignore this text', value: '__dismiss', destructive: true },
      ],
    });
    if (!choice) return;
    if (choice === '__dismiss') onDismiss(text);
    else onAssign(text, choice as AssignTarget);
  };

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text variant="subhead" weight="semibold">
          Unplaced text
        </Text>
        <Text variant="footnote" color="textSecondary">
          Tap to add it to a field
        </Text>
      </View>
      <View style={styles.chips}>
        {items.map((t) => (
          <Chip key={t} label={t} trailingIcon={Plus} onPress={() => void choose(t)} accessibilityLabel={`Assign "${t}"`} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  head: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
