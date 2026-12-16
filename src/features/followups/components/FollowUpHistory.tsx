import { ArrowRight, CalendarClock, CloudOff } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text, toneColors } from '@/components/ui';
import { formatDateTime, formatDay } from '@/lib/dates';
import { useAuthStore } from '@/stores/authStore';
import { useTheme } from '@/theme';

import { followUpStatusMeta } from '../status';
import type { FollowUpRecord } from '../types';

/** Round status icon on its soft tone background. */
export function StatusIcon({ status, size = 32 }: { status: string | null | undefined; size?: number }) {
  const theme = useTheme();
  const meta = followUpStatusMeta(status);
  const t = toneColors(theme.colors, meta.tone);
  const Icon = meta.icon;
  return (
    <View
      style={[
        styles.icon,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: t.bg,
        },
      ]}
    >
      <Icon size={Math.round(size * 0.5)} color={t.fg} strokeWidth={2} />
    </View>
  );
}

function actor(r: FollowUpRecord, myId: string | null): string {
  if (r.eventId === null) return ''; // private history: always the user
  if (r.pending || (myId && r.userId === myId)) return 'You';
  return r.actorName || 'A member';
}

/**
 * Follow-up history, newest first. Every record shows who followed up and
 * when, the status it changed from, the notes and the next planned date.
 * Records are never edited; a later record supersedes an earlier one.
 */
export function FollowUpHistory({ records, initial = 3 }: { records: FollowUpRecord[]; initial?: number }) {
  const theme = useTheme();
  const myId = useAuthStore((s) => s.user?.id ?? null);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? records : records.slice(0, initial);

  return (
    <View style={styles.list}>
      {shown.map((r, i) => {
        const meta = followUpStatusMeta(r.status);
        const prev = r.previousStatus && r.previousStatus !== r.status ? followUpStatusMeta(r.previousStatus) : null;
        const who = actor(r, myId);
        const last = i === shown.length - 1;
        return (
          <View key={r.id} style={styles.item} accessible accessibilityLabel={describeRecord(r, who)}>
            <View style={styles.rail}>
              <StatusIcon status={r.status} />
              {!last ? <View style={[styles.line, { backgroundColor: theme.colors.border }]} /> : null}
            </View>
            <View style={[styles.body, !last && styles.bodySpaced]}>
              <View style={styles.titleRow}>
                <Text variant="callout" weight="semibold" style={styles.shrink} numberOfLines={1}>
                  {meta.label}
                </Text>
                {prev ? (
                  <View style={styles.from}>
                    <ArrowRight size={12} color={theme.colors.textTertiary} />
                    <Text variant="caption" color="textTertiary" numberOfLines={1}>
                      from {prev.short}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text variant="footnote" color="textSecondary">
                {[who, formatDateTime(r.followedUpAt)].filter(Boolean).join(' · ')}
              </Text>
              {r.notes ? (
                <Text variant="subhead" style={styles.notes}>
                  {r.notes}
                </Text>
              ) : null}
              {r.nextFollowUpAt ? (
                <View style={styles.meta}>
                  <CalendarClock size={13} color={theme.colors.textSecondary} />
                  <Text variant="caption" color="textSecondary">
                    Next follow-up {formatDay(r.nextFollowUpAt)}
                  </Text>
                </View>
              ) : null}
              {r.pending ? (
                <View style={styles.meta}>
                  <CloudOff size={13} color={theme.colors.warning} />
                  <Text variant="caption" color="warning">
                    Saved on this phone — uploads when you are online
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      {records.length > initial ? (
        <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8} accessibilityRole="button" style={styles.more}>
          <Text variant="footnote" weight="semibold" style={{ color: theme.colors.accent }}>
            {expanded ? 'Show less' : `Show full history (${records.length})`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function describeRecord(r: FollowUpRecord, who: string): string {
  const meta = followUpStatusMeta(r.status);
  return [
    meta.label,
    who ? `by ${who}` : '',
    formatDateTime(r.followedUpAt),
    r.notes,
    r.nextFollowUpAt ? `next follow-up ${formatDay(r.nextFollowUpAt)}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  item: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: 32 },
  line: { width: 2, flex: 1, marginVertical: 4, borderRadius: 1 },
  icon: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2, paddingTop: 5 },
  bodySpaced: { paddingBottom: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 1 },
  from: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  notes: { marginTop: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  more: { paddingVertical: 8, alignSelf: 'flex-start', marginLeft: 44 },
});
