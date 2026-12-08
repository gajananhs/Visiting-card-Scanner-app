import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { dueLabel, formatDateTime } from '@/lib/dates';
import { useTheme } from '@/theme';
import type { FollowUpReminder } from '@/types/models';

export interface ReminderRowProps {
  reminder: FollowUpReminder & { contactName?: string | null; contactCompany?: string | null };
  onPress?: () => void;
  onLongPress?: () => void;
  onToggle: () => void;
  /** Hide the contact line (e.g. on the contact's own profile). */
  hideContact?: boolean;
}

export function ReminderRow({ reminder: r, onPress, onLongPress, onToggle, hideContact }: ReminderRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const done = r.status === 'done';
  const due = dueLabel(r.dueAt);
  const who = [r.contactName, r.contactCompany].filter(Boolean).join(' · ');
  const meta = done ? `Done ${formatDateTime(r.completedAt)}` : due.label;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${who && !hideContact ? `, ${who}` : ''}, ${meta}`}
      accessibilityHint="Long press for snooze and more options"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.surfacePressed : 'transparent' }]}
    >
      <ScalePressable
        onPress={onToggle}
        haptic={false}
        hitSlop={8}
        scaleTo={0.85}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? 'Mark as not done' : 'Mark as done'}
        style={[
          styles.check,
          {
            borderColor: done ? c.accent : due.overdue ? c.danger : c.borderStrong,
            backgroundColor: done ? c.accent : 'transparent',
          },
        ]}
      >
        {done ? <Check size={14} color={c.onAccent} strokeWidth={3} /> : null}
      </ScalePressable>
      <View style={styles.body}>
        <Text
          variant="callout"
          weight="medium"
          numberOfLines={2}
          color={done ? 'textTertiary' : 'text'}
          style={done ? styles.strike : undefined}
        >
          {r.title}
        </Text>
        {who && !hideContact ? (
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {who}
          </Text>
        ) : null}
        {r.notes ? (
          <Text variant="footnote" color="textTertiary" numberOfLines={1}>
            {r.notes}
          </Text>
        ) : null}
      </View>
      <Text
        variant="caption"
        weight="medium"
        color={done ? 'textTertiary' : due.overdue ? 'danger' : 'textSecondary'}
        style={styles.due}
        numberOfLines={2}
      >
        {meta}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 56 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  body: { flex: 1, gap: 2 },
  strike: { textDecorationLine: 'line-through' },
  due: { maxWidth: 110, textAlign: 'right', marginTop: 2 },
});
