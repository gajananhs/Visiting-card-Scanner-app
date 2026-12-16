import { router } from 'expo-router';
import { CalendarDays, ChevronRight, ListChecks, MapPin, Users, UsersRound } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Badge, Card, SectionHeader, Text, toneColors, type BadgeTone } from '@/components/ui';
import { relativeTime } from '@/lib/dates';
import { pluralize } from '@/lib/strings';
import { useAuthStore } from '@/stores/authStore';
import { useTheme } from '@/theme';

import { describeActivity } from '../api';
import { formatEventDates } from '../../format';
import { eventPhase, homeEvents, PHASE_LABEL, type EventPhase } from '../eventPhase';
import { useEventOverview } from '../hooks';
import type { EventOverview } from '../types';
import { activityVisual } from '../activityVisual';

const PHASE_TONE: Record<EventPhase, BadgeTone> = {
  live: 'success',
  upcoming: 'info',
  ended: 'neutral',
  undated: 'accent',
};

/**
 * Home screen "Events": the user's running and recent team events with live
 * counts (members, cards scanned by everyone, cards followed up) and the
 * latest activity. Hidden when the user is in no team event, to keep the
 * home screen clean.
 */
export function HomeEventsSection({ style }: { style?: StyleProp<ViewStyle> }) {
  const { events, loaded } = useEventOverview();
  const [today] = useState(() => new Date());
  const shown = homeEvents(events, today);
  if (!loaded || !shown.length) return null;
  return (
    <View>
      <SectionHeader
        title="Events"
        actionLabel={events.length > shown.length ? 'All events' : 'Events'}
        onAction={() => router.push('/events')}
        style={style}
      />
      <View style={styles.list}>
        {shown.map((e) => (
          <EventCard key={e.eventId} event={e} phase={eventPhase(e.startsOn, e.endsOn, today)} />
        ))}
      </View>
    </View>
  );
}

function EventCard({ event: e, phase }: { event: EventOverview; phase: EventPhase }) {
  const theme = useTheme();
  const myId = useAuthStore((s) => s.user?.id ?? null);
  const dates = formatEventDates(e.startsOn, e.endsOn);
  const place = [e.location, e.city].filter(Boolean).join(', ');
  const last = e.lastActivity;
  const visual = last ? activityVisual(last) : null;
  const vt = visual ? toneColors(theme.colors, visual.tone) : null;
  const LastIcon = visual?.icon;
  return (
    <Card
      onPress={() =>
        router.push({
          pathname: '/events/shared/[id]',
          params: { id: e.eventId },
        })
      }
      accessibilityLabel={[
        e.name,
        PHASE_LABEL[phase],
        dates,
        place,
        pluralize(e.memberCount, 'member'),
        `${pluralize(e.contactCount, 'card')} scanned`,
        `${e.followedUpCount} followed up`,
      ]
        .filter(Boolean)
        .join(', ')}
      style={styles.card}
    >
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: theme.colors.infoSoft }]}>
          <UsersRound size={20} color={theme.colors.info} />
        </View>
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
              {e.name}
            </Text>
            <Badge label={PHASE_LABEL[phase]} tone={PHASE_TONE[phase]} />
          </View>
          {dates ? <Meta icon={CalendarDays} text={dates} /> : null}
          {place ? <Meta icon={MapPin} text={place} /> : null}
        </View>
        <ChevronRight size={18} color={theme.colors.textTertiary} />
      </View>
      <View style={[styles.counts, { borderTopColor: theme.colors.border }]}>
        <Count icon={UsersRound} value={e.memberCount} label={e.memberCount === 1 ? 'member' : 'members'} />
        <Count icon={Users} value={e.contactCount} label="cards scanned" />
        <Count icon={ListChecks} value={e.followedUpCount} label="followed up" />
      </View>
      {last && LastIcon && vt ? (
        <View style={styles.last}>
          <View style={[styles.lastIcon, { backgroundColor: vt.bg }]}>
            <LastIcon size={12} color={vt.fg} />
          </View>
          <Text variant="caption" color="textSecondary" numberOfLines={1} style={styles.flex}>
            {describeActivity(last, { myId })} · {relativeTime(last.createdAt)}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

function Meta({ icon: Icon, text }: { icon: typeof MapPin; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.meta}>
      <Icon size={13} color={theme.colors.textTertiary} />
      <Text variant="footnote" color="textSecondary" numberOfLines={1} style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

function Count({ icon: Icon, value, label }: { icon: typeof MapPin; value: number; label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.count}>
      <Icon size={13} color={theme.colors.textTertiary} />
      <Text variant="footnote" weight="semibold" tabular>
        {value}
      </Text>
      <Text variant="caption" color="textTertiary" numberOfLines={1} style={styles.shrink}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: { gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  counts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  count: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  last: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lastIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
