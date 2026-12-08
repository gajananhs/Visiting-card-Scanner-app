import { StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { SCALAR_LABELS, type ScalarField } from '@/features/duplicates';
import { useTheme } from '@/theme';
import type { ContactDraft } from '@/types/models';

/** Per-field choice between the existing contact and the new scan. */
export function MergeChoices({
  conflicts,
  existing,
  scanned,
  choices,
  onChange,
}: {
  conflicts: ScalarField[];
  existing: ContactDraft;
  scanned: ContactDraft;
  choices: Partial<Record<ScalarField, 'primary' | 'secondary'>>;
  onChange: (field: ScalarField, choice: 'primary' | 'secondary') => void;
}) {
  const theme = useTheme();
  if (!conflicts.length) {
    return (
      <Text variant="footnote" color="textSecondary">
        No conflicting details — new phone numbers, emails and links will be added to the existing contact.
      </Text>
    );
  }
  return (
    <View style={styles.root}>
      <Text variant="footnote" color="textSecondary">
        These details differ. Choose what to keep — new numbers, emails and links are always added.
      </Text>
      {conflicts.map((f) => {
        const current = choices[f] ?? 'secondary';
        return (
          <View key={f} style={styles.field}>
            <Text variant="caption" weight="semibold" color="textTertiary">
              {SCALAR_LABELS[f].toUpperCase()}
            </Text>
            <View style={styles.options}>
              {(['primary', 'secondary'] as const).map((side) => {
                const selected = current === side;
                return (
                  <ScalePressable
                    key={side}
                    onPress={() => onChange(f, side)}
                    haptic="selection"
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[
                      styles.option,
                      {
                        borderColor: selected ? theme.colors.accent : theme.colors.border,
                        backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surface,
                        borderRadius: theme.radii.md,
                      },
                    ]}
                  >
                    <Text variant="caption" color="textSecondary">
                      {side === 'primary' ? 'Existing' : 'From scan'}
                    </Text>
                    <Text variant="subhead" weight={selected ? 'semibold' : 'regular'} numberOfLines={2}>
                      {(side === 'primary' ? existing : scanned)[f]}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 14 },
  field: { gap: 6 },
  options: { flexDirection: 'row', gap: 8 },
  option: { flex: 1, borderWidth: 1.5, padding: 10, gap: 2 },
});
