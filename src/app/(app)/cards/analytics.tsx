import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { BarChart3, CloudOff, Eye, ShieldCheck } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Card, Chip, EmptyState, GroupLabel, ListGroup, ListRow, ScalePressable, Screen, ScreenHeader, SegmentedControl, Skeleton, Text } from '@/components/ui';
import { cardsRepo } from '@/db';
import {
  fetchViewStats,
  shortDay,
  summarizeViews,
  totalViews,
  VIEW_RANGES,
  type ViewRangeDays,
  type ViewStatsResult,
} from '@/features/cards/analytics';
import { refreshCardViewCounts } from '@/features/cards/service';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { useTheme } from '@/theme';

const CHART_HEIGHT = 140;

/** Owner-only card view analytics: totals, recent views per day and per card. */
export default function CardAnalyticsScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ card?: string }>();
  const { data: cards } = useLiveQuery(() => cardsRepo.listCards(), [], ['digital_cards']);
  const [days, setDays] = useState<ViewRangeDays>(30);
  const [cardId, setCardId] = useState<string | null>(params.card ? String(params.card) : null);
  const [loaded, setLoaded] = useState<{ days: number; result: ViewStatsResult } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refreshCardViewCounts().catch(() => {});
    }, []),
  );

  useEffect(() => {
    let alive = true;
    void fetchViewStats(days).then((r) => {
      if (alive) setLoaded({ days, result: r });
    });
    return () => {
      alive = false;
    };
  }, [days]);

  const result = loaded?.days === days ? loaded.result : null;
  const header = <ScreenHeader title="Card views" />;
  const list = cards ?? [];
  const scoped = cardId ? list.filter((c) => c.id === cardId) : list;
  const allTime = totalViews(scoped);
  const summary = result?.status === 'ok' ? summarizeViews(result.rows, days, new Date(), cardId) : null;

  if (cards && !cards.length) {
    return (
      <Screen header={header}>
        <EmptyState icon={BarChart3} title="No cards yet" message="Create a digital card and share its link to start counting views." />
      </Screen>
    );
  }

  const chartWidth = width - theme.spacing.xl * 2 - 32;
  const bars = summary?.daily ?? [];
  const max = Math.max(1, ...bars.map((b) => b.views));
  const gap = bars.length > 31 ? 1 : 2;
  const barW = bars.length ? Math.max(2, (chartWidth - gap * (bars.length - 1)) / bars.length) : 0;
  const picked = selected !== null ? bars[selected] : summary?.peak ?? null;

  return (
    <Screen header={header}>
      <SegmentedControl<`${ViewRangeDays}`>
        options={VIEW_RANGES.map((r) => ({ label: r.label, value: `${r.days}` as const }))}
        value={`${days}`}
        onChange={(v) => {
          setSelected(null);
          setDays(Number(v) as ViewRangeDays);
        }}
      />

      {list.length > 1 ? (
        <View style={styles.chips}>
          <Chip label="All cards" selected={!cardId} onPress={() => {
            setSelected(null);
            setCardId(null);
          }} />
          {list.map((c) => (
            <Chip key={c.id} label={c.label || 'Card'} selected={cardId === c.id} onPress={() => setCardId(c.id)} />
          ))}
        </View>
      ) : null}

      <View style={styles.tiles}>
        <Tile label="All-time views" value={String(allTime)} />
        <Tile label={`Last ${days} days`} value={summary ? String(summary.inRange) : '—'} />
      </View>

      <Card padded style={styles.chartCard}>
        <Text variant="subhead" weight="semibold">
          Views per day, last {days} days
        </Text>
        {result === null ? (
          <Skeleton height={CHART_HEIGHT} radius={8} />
        ) : result.status === 'signed-out' ? (
          <Notice icon={CloudOff} text="Sign in to see recent views. All-time totals update when your cards sync." />
        ) : result.status === 'error' ? (
          <Notice icon={CloudOff} text={result.message} />
        ) : (
          <>
            <Text variant="footnote" color="textSecondary" accessibilityLiveRegion="polite">
              {picked && picked.views > 0
                ? `${shortDay(picked.day)} · ${pluralize(picked.views, 'view')}${selected === null ? ' (busiest day)' : ''}`
                : summary && summary.inRange === 0
                  ? 'No views in this period yet'
                  : 'Tap a bar to see that day'}
            </Text>
            <View
              style={[styles.chart, { height: CHART_HEIGHT, borderBottomColor: theme.colors.borderStrong }]}
              accessible
              accessibilityLabel={`Bar chart of views per day. ${summary ? pluralize(summary.inRange, 'view') : ''} in the last ${days} days.`}
            >
              {bars.map((b, i) => {
                const h = b.views ? Math.max(4, (b.views / max) * (CHART_HEIGHT - 8)) : 0;
                const active = selected === i;
                return (
                  <ScalePressable
                    key={b.day}
                    onPress={() => setSelected(active ? null : i)}
                    accessibilityRole="button"
                    accessibilityLabel={`${shortDay(b.day)}: ${pluralize(b.views, 'view')}`}
                    hitSlop={{ top: 8, bottom: 8 }}
                    scaleTo={1}
                    style={[styles.barHit, { width: barW, marginRight: i === bars.length - 1 ? 0 : gap }]}
                  >
                    <View
                      style={{
                        height: h,
                        width: barW,
                        borderTopLeftRadius: Math.min(4, barW / 2),
                        borderTopRightRadius: Math.min(4, barW / 2),
                        backgroundColor: active ? theme.colors.text : theme.colors.accent,
                        opacity: selected === null || active ? 1 : 0.45,
                      }}
                    />
                  </ScalePressable>
                );
              })}
            </View>
            <View style={styles.axis}>
              <Text variant="caption" color="textTertiary">
                {bars[0] ? shortDay(bars[0].day) : ''}
              </Text>
              <Text variant="caption" color="textTertiary">
                Today
              </Text>
            </View>
          </>
        )}
      </Card>

      <GroupLabel title="By card" style={styles.label} />
      <ListGroup>
        {list.map((c) => (
          <ListRow
            key={c.id}
            icon={Eye}
            title={c.label || 'Card'}
            subtitle={`${summary ? `${summary.perCard[c.id] ?? 0} in ${days} days · ` : ''}${c.isActive ? 'Public link on' : 'Public link off'}`}
            value={String(c.viewCount)}
            onPress={() => setCardId(cardId === c.id ? null : c.id)}
          />
        ))}
      </ListGroup>

      <View style={styles.note}>
        <ShieldCheck size={16} color={theme.colors.textTertiary} />
        <Text variant="caption" color="textTertiary" style={styles.flex}>
          A view is counted once per visitor per day. Your own visits and link previews are not counted. Event Card Scanner never records who
          viewed your card, their device or location. Days are in UTC.
        </Text>
      </View>
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg }]}>
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
      <Text variant="title1">{value}</Text>
    </View>
  );
}

function Notice({ icon: Icon, text }: { icon: typeof CloudOff; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.notice}>
      <Icon size={18} color={theme.colors.textTertiary} />
      <Text variant="footnote" color="textSecondary" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  tiles: { flexDirection: 'row', gap: 12, marginTop: 16 },
  tile: { flex: 1, padding: 14, gap: 2, borderWidth: StyleSheet.hairlineWidth },
  chartCard: { marginTop: 16, gap: 10 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: StyleSheet.hairlineWidth },
  barHit: { height: '100%', justifyContent: 'flex-end' },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 24 },
  label: { marginTop: 22 },
  note: { flexDirection: 'row', gap: 8, marginTop: 18 },
});
