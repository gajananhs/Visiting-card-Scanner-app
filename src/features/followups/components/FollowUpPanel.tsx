import { CalendarClock, History, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Skeleton, Text } from '@/components/ui';
import { dueLabel, formatDay } from '@/lib/dates';
import { useTheme } from '@/theme';

import { followUpStatusMeta, isOverdue } from '../status';
import type { CurrentFollowUp, FollowUpRecord } from '../types';
import { FollowUpBadge } from './FollowUpBadge';
import { FollowUpHistory, StatusIcon } from './FollowUpHistory';

/**
 * Follow-up section of a contact or shared card: the current status, when the
 * last and next follow-ups are, a button to record one, and the history.
 */
export function FollowUpPanel({
  current,
  records,
  loading,
  onRecord,
  scopeNote,
  disabled,
}: {
  current: CurrentFollowUp;
  records: FollowUpRecord[];
  loading?: boolean;
  onRecord?: () => void;
  /** Who can see this history (e.g. "Shared with the event team"). */
  scopeNote?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const meta = followUpStatusMeta(current.status);
  const overdue = isOverdue(current);
  const next = current.nextFollowUpAt ? dueLabel(current.nextFollowUpAt) : null;

  return (
    <View style={styles.wrap}>
      <Card style={styles.card}>
        <View style={styles.head}>
          <StatusIcon status={current.status} size={40} />
          <View style={styles.headBody}>
            <Text variant="overline" color="textTertiary">
              Follow-up status
            </Text>
            <View style={styles.statusRow}>
              <Text variant="title3" numberOfLines={1} style={styles.shrink}>
                {meta.label}
              </Text>
              {overdue ? <FollowUpBadge status={current.status} nextFollowUpAt={current.nextFollowUpAt} /> : null}
            </View>
          </View>
        </View>
        {loading ? (
          <Skeleton height={14} width="60%" />
        ) : (
          <View style={styles.facts}>
            <View style={styles.fact}>
              <History size={14} color={theme.colors.textSecondary} />
              <Text variant="footnote" color="textSecondary" style={styles.shrink}>
                {current.lastFollowUpAt
                  ? `Last follow-up ${formatDay(current.lastFollowUpAt)}${current.lastActorName ? ` by ${current.lastActorName}` : ''}`
                  : 'No follow-up recorded yet'}
              </Text>
            </View>
            {next ? (
              <View style={styles.fact}>
                <CalendarClock size={14} color={overdue ? theme.colors.danger : theme.colors.textSecondary} />
                <Text variant="footnote" color={overdue ? 'danger' : 'textSecondary'} style={styles.shrink}>
                  Next follow-up {next.label}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        {onRecord ? <Button label="Record follow-up" icon={Plus} onPress={onRecord} disabled={disabled} fullWidth /> : null}
        {scopeNote ? (
          <Text variant="caption" color="textTertiary">
            {scopeNote}
          </Text>
        ) : null}
      </Card>
      {records.length ? <FollowUpHistory records={records} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headBody: { flex: 1, gap: 2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 1 },
  facts: { gap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
