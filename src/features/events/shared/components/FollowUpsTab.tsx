import { router } from 'expo-router';
import { CalendarClock, ChartNoAxesColumn, ListChecks } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, EmptyState, GroupLabel, ListGroup, ListRow, Skeleton, Text, toneColors } from '@/components/ui';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { followUpTotals, percent } from '@/features/followups/stats';
import { FOLLOW_UP_STATUSES, followUpStatusMeta, isOverdue } from '@/features/followups/status';
import type { CurrentFollowUp } from '@/features/followups/types';
import { dueLabel } from '@/lib/dates';
import { useTheme, type ColorPalette } from '@/theme';

import type { SharedContactItem } from '../merge';
import type { FollowUpOverview } from '../types';

/** Bar colour per status: the badge tone, with the two neutral statuses told apart. */
function barColor(colors: ColorPalette, status: string): string {
  if (status === 'pending') return colors.borderStrong;
  if (status === 'wrong_contact') return colors.textSecondary;
  const meta = followUpStatusMeta(status);
  return meta.tone === 'neutral' ? colors.textTertiary : toneColors(colors, meta.tone).fg;
}

/**
 * Follow-up overview of an event, for every member: how many cards were
 * followed up, where they stand, what is overdue, and what each member did.
 * Card totals include this phone's records that are still uploading; the
 * member table comes from the server's records.
 */
export function FollowUpsTab({
  overview,
  contacts,
  statusOf,
  eventId,
  myId,
  offline,
}: {
  overview: FollowUpOverview | null;
  contacts: SharedContactItem[];
  statusOf: (id: string) => CurrentFollowUp;
  eventId: string;
  myId: string | null;
  offline: boolean;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const [now] = useState(() => Date.now());
  const current = contacts.map((x) => statusOf(x.contact.id));
  const totals = followUpTotals(current, now);

  if (!contacts.length) {
    return (
      <EmptyState
        compact
        icon={ListChecks}
        title="Nothing to follow up yet"
        message="When members scan or share cards, their follow-up progress appears here."
      />
    );
  }

  const statuses = [
    ...FOLLOW_UP_STATUSES,
    ...Object.keys(totals.byStatus).filter((k) => !(FOLLOW_UP_STATUSES as readonly string[]).includes(k)),
  ];
  const tiles: { label: string; value: number; color: string }[] = [
    { label: 'Cards scanned', value: totals.cards, color: c.text },
    { label: 'Followed up', value: totals.followedUp, color: c.accent },
    {
      label: 'Overdue',
      value: totals.overdue,
      color: totals.overdue ? c.danger : c.textTertiary,
    },
    ...statuses.map((s) => ({
      label: followUpStatusMeta(s).label,
      value: totals.byStatus[s] ?? 0,
      color: barColor(c, s),
    })),
  ];
  const overdue = contacts
    .map((x) => ({ item: x, cur: statusOf(x.contact.id) }))
    .filter((x) => isOverdue(x.cur, now))
    .sort((a, b) => Date.parse(a.cur.nextFollowUpAt ?? '') - Date.parse(b.cur.nextFollowUpAt ?? ''));
  const members = [...(overview?.members ?? [])].sort(
    (a, b) => b.followUps - a.followUps || b.conversions - a.conversions || b.cardsScanned - a.cardsScanned,
  );
  const done = percent(totals.followedUp, totals.cards);

  return (
    <View style={styles.root}>
      <Card style={styles.progressCard}>
        <View style={styles.progressHead}>
          <Text variant="subhead" weight="semibold">
            {totals.followedUp} of {totals.cards} cards followed up
          </Text>
          <Text variant="subhead" weight="semibold" tabular>
            {done}%
          </Text>
        </View>
        <View
          style={[styles.track, { backgroundColor: c.surfaceMuted }]}
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: done }}
          accessibilityLabel="Cards followed up"
        >
          <View style={[styles.fill, { width: `${done}%`, backgroundColor: c.accent }]} />
        </View>

        <Text variant="overline" color="textTertiary" style={styles.distLabel}>
          Current status
        </Text>
        <View
          style={styles.stack}
          accessibilityLabel={statuses.map((s) => `${followUpStatusMeta(s).label} ${totals.byStatus[s] ?? 0}`).join(', ')}
        >
          {statuses
            .filter((s) => (totals.byStatus[s] ?? 0) > 0)
            .map((s) => (
              <View key={s} style={[styles.segment, { flex: totals.byStatus[s], backgroundColor: barColor(c, s) }]} />
            ))}
        </View>
        <View style={styles.legend}>
          {statuses
            .filter((s) => (totals.byStatus[s] ?? 0) > 0)
            .map((s) => (
              <View key={s} style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: barColor(c, s) }]} />
                <Text variant="caption" color="textSecondary">
                  {followUpStatusMeta(s).short} {totals.byStatus[s]}
                </Text>
              </View>
            ))}
        </View>
      </Card>

      <View style={styles.grid}>
        {tiles.map((t) => (
          <Card key={t.label} style={styles.tile} accessibilityLabel={`${t.value} ${t.label}`}>
            <View style={[styles.tileDot, { backgroundColor: t.color }]} />
            <Text variant="title2" tabular>
              {t.value}
            </Text>
            <Text variant="caption" color="textSecondary" numberOfLines={2}>
              {t.label}
            </Text>
          </Card>
        ))}
      </View>

      {overdue.length ? (
        <View>
          <GroupLabel title={`Overdue follow-ups (${overdue.length})`} />
          <ListGroup>
            {overdue.slice(0, 10).map(({ item, cur }) => (
              <ListRow
                key={item.contact.id}
                icon={CalendarClock}
                iconTint={c.danger}
                iconBackground={c.dangerSoft}
                title={item.contact.fullName || item.contact.company || 'Unnamed contact'}
                subtitle={`Was due ${dueLabel(cur.nextFollowUpAt).label.replace(/^Overdue · /, '')}${cur.lastActorName ? ` · last by ${cur.lastActorName}` : ''}`}
                trailing={<FollowUpBadge status={cur.status} />}
                chevron
                onPress={() =>
                  router.push({
                    pathname: '/events/shared/contact/[id]',
                    params: { id: item.contact.id, eventId },
                  })
                }
              />
            ))}
          </ListGroup>
        </View>
      ) : null}

      <View>
        <GroupLabel title="Member performance" />
        {overview ? (
          <Card padded={false} style={styles.table}>
            <View style={[styles.tr, styles.th, { borderBottomColor: c.border }]}>
              <Text variant="caption" weight="semibold" color="textSecondary" style={styles.nameCol}>
                Member
              </Text>
              <Text variant="caption" weight="semibold" color="textSecondary" style={styles.numCol} align="right">
                Cards scanned
              </Text>
              <Text variant="caption" weight="semibold" color="textSecondary" style={styles.numCol} align="right">
                Follow-ups completed
              </Text>
              <Text variant="caption" weight="semibold" color="textSecondary" style={styles.numCol} align="right">
                Leads converted
              </Text>
            </View>
            {members.map((m, i) => (
              <View
                key={m.userId}
                style={[
                  styles.tr,
                  i < members.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: c.border,
                  },
                ]}
                accessible
                accessibilityLabel={`${m.name}: ${m.cardsScanned} cards scanned, ${m.followUps} follow-ups completed, ${m.conversions} leads converted`}
              >
                <View style={styles.nameCol}>
                  <Text variant="subhead" weight="medium" numberOfLines={1}>
                    {m.userId === myId ? `${m.name} (you)` : m.name}
                  </Text>
                  {m.status !== 'active' || m.role === 'owner' ? (
                    <Text variant="caption" color="textTertiary">
                      {m.status === 'active' ? 'Owner' : 'Former member'}
                    </Text>
                  ) : null}
                </View>
                <Text variant="subhead" style={styles.numCol} align="right" tabular>
                  {m.cardsScanned}
                </Text>
                <Text variant="subhead" style={styles.numCol} align="right" tabular>
                  {m.followUps}
                </Text>
                <Text
                  variant="subhead"
                  weight={m.conversions ? 'semibold' : undefined}
                  style={[styles.numCol, m.conversions ? { color: c.accent } : null]}
                  align="right"
                  tabular
                >
                  {m.conversions}
                </Text>
              </View>
            ))}
          </Card>
        ) : offline ? (
          <EmptyState
            compact
            icon={ChartNoAxesColumn}
            title="You're offline"
            message="Member statistics load when you're back online."
          />
        ) : (
          <Skeleton height={140} radius={16} />
        )}
        <Text variant="caption" color="textTertiary" style={styles.footnote}>
          Counted from the records members saved. Leads converted counts follow-ups that moved a card to a lead or customer.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18 },
  progressCard: { gap: 10 },
  progressHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  distLabel: { marginTop: 6 },
  stack: {
    flexDirection: 'row',
    height: 12,
    gap: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  segment: { height: 12 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    flexBasis: '30%',
    flexGrow: 1,
    gap: 2,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  tileDot: { width: 8, height: 8, borderRadius: 4, marginBottom: 4 },
  table: { overflow: 'hidden' },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  th: { borderBottomWidth: StyleSheet.hairlineWidth },
  nameCol: { flex: 1.6 },
  numCol: { flex: 1 },
  footnote: { marginTop: 6, paddingHorizontal: 2 },
});
