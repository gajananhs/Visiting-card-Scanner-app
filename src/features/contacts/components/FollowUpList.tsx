import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { ListGroup, ListRow, ScalePressable } from '@/components/ui';
import { notesRepo } from '@/db';
import { completeFollowUp, reopenFollowUp } from '@/features/reminders/service';
import { dueLabel, formatDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';
import type { FollowUpReminder } from '@/types/models';

export function FollowUpList({ reminders }: { reminders: FollowUpReminder[] }) {
  const theme = useTheme();
  return (
    <ListGroup>
      {reminders.map((r) => {
        const done = r.status === 'done';
        const due = dueLabel(r.dueAt);
        return (
          <ListRow
            key={r.id}
            title={r.title}
            subtitle={done ? `Done ${formatDay(r.completedAt)}` : due.label}
            onPress={() => router.push({ pathname: '/reminders/edit', params: { id: r.id } })}
            leading={
              <ScalePressable
                onPress={() => {
                  haptics.success();
                  if (done) {
                    void reopenFollowUp(r.id);
                  } else {
                    void completeFollowUp(r.id).then(() =>
                      r.contactId ? notesRepo.logInteraction(r.contactId, 'reminder_done', `Follow-up done: ${r.title}`) : undefined,
                    );
                  }
                }}
                hitSlop={10}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                accessibilityLabel={done ? 'Mark as not done' : 'Mark as done'}
                style={[
                  styles.check,
                  {
                    borderColor: done ? theme.colors.accent : due.overdue ? theme.colors.danger : theme.colors.borderStrong,
                    backgroundColor: done ? theme.colors.accent : 'transparent',
                  },
                ]}
              >
                {done ? <Check size={14} color={theme.colors.onAccent} strokeWidth={3} /> : null}
              </ScalePressable>
            }
            trailing={due.overdue && !done ? <View style={[styles.dot, { backgroundColor: theme.colors.danger }]} /> : null}
          />
        );
      })}
    </ListGroup>
  );
}

const styles = StyleSheet.create({
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
