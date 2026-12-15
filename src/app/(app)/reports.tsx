import { router } from 'expo-router';
import { BarChart3 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, EmptyState, GroupLabel, Screen, ScreenHeader, SegmentedControl, Text } from '@/components/ui';
import { reportsRepo } from '@/db';
import { INTERACTION_LABELS } from '@/features/data/exportModel';
import { formatDeal } from '@/features/leads/format';
import { LEAD_STATUS_LABELS } from '@/features/leads/status';
import { PERIOD_LABELS, barFraction, conversionRate, percent, periodStart, pipelineCounts, type ReportPeriod } from '@/features/reports/summary';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useTheme } from '@/theme';

const SOURCE_LABELS: Record<string, string> = {
  scan: 'Scanned cards',
  manual: 'Added by hand',
  import_csv: 'Spreadsheet import',
  import_device: 'Phone contacts',
  qr: 'QR codes',
  merge: 'Merges',
};

/** Numbers from this phone's data; works offline. Nothing is estimated. */
export default function ReportsScreen() {
  const [period, setPeriod] = useState<ReportPeriod>('30d');
  const { data } = useLiveQuery(
    () => reportsRepo.reportData(periodStart(period)),
    [period],
    ['contacts', 'follow_up_reminders', 'contact_interactions', 'event_contacts', 'networking_events'],
  );

  if (data && data.totalContacts === 0) {
    return (
      <Screen header={<ScreenHeader title="Reports" />}>
        <EmptyState icon={BarChart3} title="Nothing to report yet" message="Reports fill in as you scan cards and work your leads." />
      </Screen>
    );
  }

  const pipeline = data ? pipelineCounts(data.byStatus) : [];
  const maxStatus = Math.max(0, ...pipeline.map((p) => p.count));
  const activityMax = Math.max(0, ...(data?.activityInPeriod ?? []).map((a) => a.count));
  const sourceMax = Math.max(0, ...(data?.bySource ?? []).map((s) => s.count));

  return (
    <Screen header={<ScreenHeader title="Reports" />}>
      <View style={styles.root}>
        <SegmentedControl<ReportPeriod>
          options={(Object.keys(PERIOD_LABELS) as ReportPeriod[]).map((p) => ({ label: PERIOD_LABELS[p], value: p }))}
          value={period}
          onChange={setPeriod}
        />

        <View style={styles.tiles}>
          <Tile label="Contacts" value={String(data?.totalContacts ?? '–')} />
          <Tile label={`Added · ${PERIOD_LABELS[period]}`} value={String(data?.addedInPeriod ?? '–')} />
          <Tile label="Conversion" value={data ? percent(conversionRate(data.byStatus)) : '–'} hint="of decided leads" />
          <Tile
            label="Follow-ups due"
            value={String(data?.followUps.pending ?? '–')}
            hint={data?.followUps.overdue ? `${data.followUps.overdue} overdue` : undefined}
            onPress={() => router.push('/reminders')}
          />
        </View>

        {data && (data.openDeals.length || data.wonDeals.length) ? (
          <View>
            <GroupLabel title="Deal value" />
            <Card style={styles.card}>
              {data.openDeals.map((d) => (
                <Row key={`o${d.currency}`} label={`Open pipeline${d.currency ? '' : ' (no currency)'}`} value={`${formatDeal(d.total, d.currency)} · ${d.count}`} />
              ))}
              {data.wonDeals.map((d) => (
                <Row key={`w${d.currency}`} label="Converted" value={`${formatDeal(d.total, d.currency)} · ${d.count}`} />
              ))}
            </Card>
          </View>
        ) : null}

        <View>
          <GroupLabel title="Pipeline · all leads" />
          <Card style={styles.card}>
            {pipeline.map((p) => (
              <Bar key={p.status} label={LEAD_STATUS_LABELS[p.status]} value={p.count} fraction={barFraction(p.count, maxStatus)} />
            ))}
          </Card>
        </View>

        <View>
          <GroupLabel title={`Activity · ${PERIOD_LABELS[period]}`} />
          <Card style={styles.card}>
            {data?.activityInPeriod.length ? (
              data.activityInPeriod.map((a) => (
                <Bar key={a.type} label={INTERACTION_LABELS[a.type]} value={a.count} fraction={barFraction(a.count, activityMax)} />
              ))
            ) : (
              <Text variant="subhead" color="textTertiary">
                No calls, messages, meetings or notes logged in this period.
              </Text>
            )}
            <Row label="Follow-ups completed" value={String(data?.followUps.doneInPeriod ?? 0)} />
          </Card>
        </View>

        {data?.bySource.length ? (
          <View>
            <GroupLabel title={`Where new contacts came from · ${PERIOD_LABELS[period]}`} />
            <Card style={styles.card}>
              {data.bySource.map((s) => (
                <Bar key={s.source} label={SOURCE_LABELS[s.source] ?? s.source} value={s.count} fraction={barFraction(s.count, sourceMax)} />
              ))}
            </Card>
          </View>
        ) : null}

        {data?.topEvents.length ? (
          <View>
            <GroupLabel title="Events by leads captured" />
            <Card style={styles.card}>
              {data.topEvents.map((e) => (
                <Row
                  key={e.id}
                  label={e.name}
                  value={`${e.leads} leads · ${e.converted} converted`}
                  onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
                />
              ))}
            </Card>
          </View>
        ) : null}

        {data?.topCompanies.length ? (
          <View>
            <GroupLabel title="Companies with most contacts" />
            <Card style={styles.card}>
              {data.topCompanies.map((c) => (
                <Row key={c.company} label={c.company} value={String(c.count)} />
              ))}
            </Card>
          </View>
        ) : null}

        <Text variant="caption" color="textTertiary">
          Calculated on this phone from your own data. Conversion counts converted leads out of those converted, lost or
          not interested.
        </Text>
      </View>
    </Screen>
  );
}

function Tile({ label, value, hint, onPress }: { label: string; value: string; hint?: string; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}`}
      style={[styles.tile, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg }]}
    >
      <Text variant="title2" tabular>
        {value}
      </Text>
      <Text variant="caption" color="textSecondary" numberOfLines={1}>
        {label}
      </Text>
      {hint ? (
        <Text variant="caption" color="danger" numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** One horizontal bar: label and value in text colours, the bar in the accent hue. */
function Bar({ label, value, fraction }: { label: string; value: number; fraction: number }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.bar}>
      <View style={styles.barHead}>
        <Text variant="footnote" numberOfLines={1} style={styles.flex}>
          {label}
        </Text>
        <Text variant="footnote" weight="semibold" tabular>
          {value}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.colors.surfaceMuted }]}>
        {fraction > 0 ? <View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: theme.colors.accent }]} /> : null}
      </View>
    </View>
  );
}

function Row({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} style={styles.row}>
      <Text variant="subhead" numberOfLines={1} style={styles.flex}>
        {label}
      </Text>
      <Text variant="subhead" color="textSecondary" tabular>
        {value}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18, paddingTop: 4 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '47%', flexGrow: 1, padding: 14, gap: 2, borderWidth: StyleSheet.hairlineWidth },
  card: { gap: 12 },
  bar: { gap: 5 },
  barHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  flex: { flex: 1 },
});
