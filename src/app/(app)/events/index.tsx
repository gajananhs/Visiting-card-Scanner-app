import { router } from 'expo-router';
import { CalendarDays, ChevronRight, CloudOff, MapPin, Plus, QrCode, Radio, Users, UsersRound } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, EmptyState, GroupLabel, IconButton, Screen, ScreenHeader, Skeleton, Text } from '@/components/ui';
import { eventsRepo } from '@/db';
import { formatEventDates } from '@/features/events/format';
import { useSharedEvents } from '@/features/events/shared/hooks';
import type { SharedEventSummary } from '@/features/events/shared/types';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme';

export default function EventsScreen() {
  const theme = useTheme();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const { data, loading } = useLiveQuery(() => eventsRepo.listEvents(), [], ['networking_events', 'event_contacts', 'contacts']);
  const events = data ?? [];
  const shared = useSharedEvents();
  const sharedById = new Map(shared.events.map((e) => [e.eventId, e]));
  const joined = shared.events.filter((e) => e.role === 'member');

  return (
    <Screen
      header={
        <ScreenHeader
          title="Events"
          right={
            <View style={styles.headerActions}>
              <IconButton
                icon={QrCode}
                size={38}
                accessibilityLabel="Join an event with an invitation"
                onPress={() => router.push('/events/join')}
              />
              <IconButton
                icon={Plus}
                variant="accent"
                size={38}
                accessibilityLabel="New event"
                onPress={() => router.push('/events/edit')}
              />
            </View>
          }
        />
      }
    >
      <Text variant="subhead" color="textSecondary" style={styles.intro}>
        Group the people you meet at conferences, expos and meetups. In event mode every card you scan is added to the
        event, ready to rate and export as leads.
      </Text>

      {joined.length ? (
        <View style={styles.section}>
          <GroupLabel title="Joined events" />
          {shared.offline ? (
            <View style={styles.meta}>
              <CloudOff size={13} color={theme.colors.textTertiary} />
              <Text variant="caption" color="textTertiary">
                Offline — showing the last known list
              </Text>
            </View>
          ) : null}
          <View style={styles.list}>
            {joined.map((e) => (
              <JoinedEventCard key={e.eventId} event={e} />
            ))}
          </View>
        </View>
      ) : null}

      {joined.length && events.length ? <GroupLabel title="My events" /> : null}

      {loading && !data ? (
        <View style={styles.list}>
          {[0, 1].map((i) => (
            <Skeleton key={i} height={96} radius={16} />
          ))}
        </View>
      ) : events.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No events yet"
          message="Create an event before you head to a conference, then scan cards in quick succession. Invited to someone else's event? Join it with their QR code."
          actionLabel="Create an event"
          onAction={() => router.push('/events/edit')}
          secondaryLabel="Join an event"
          onSecondary={() => router.push('/events/join')}
        />
      ) : (
        <View style={styles.list}>
          {events.map((e) => {
            const active = e.id === activeEventId;
            const dates = formatEventDates(e.startsOn, e.endsOn);
            return (
              <Card
                key={e.id}
                onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
                accessibilityLabel={`${e.name}${active ? ', event mode on' : ''}, ${pluralize(e.contactCount, 'contact')}`}
                style={active ? { borderColor: theme.colors.accent, borderWidth: 1.5 } : undefined}
              >
                <View style={styles.cardTop}>
                  <View style={[styles.icon, { backgroundColor: active ? theme.colors.accentSoft : theme.colors.surfaceMuted }]}>
                    {active ? (
                      <Radio size={20} color={theme.colors.accent} />
                    ) : (
                      <CalendarDays size={20} color={theme.colors.textSecondary} />
                    )}
                  </View>
                  <View style={styles.cardBody}>
                    <View style={styles.titleRow}>
                      <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                        {e.name}
                      </Text>
                      {active ? <Badge label="Event mode" tone="accent" /> : null}
                      {sharedById.has(e.id) ? <Badge label="Team" tone="info" /> : null}
                    </View>
                    {dates ? (
                      <Text variant="footnote" color="textSecondary">
                        {dates}
                      </Text>
                    ) : null}
                    <View style={styles.metaRow}>
                      {e.location ? (
                        <View style={styles.meta}>
                          <MapPin size={13} color={theme.colors.textTertiary} />
                          <Text variant="caption" color="textTertiary" numberOfLines={1}>
                            {e.location}
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.meta}>
                        <Users size={13} color={theme.colors.textTertiary} />
                        <Text variant="caption" color="textTertiary">
                          {pluralize(e.contactCount, 'contact')}
                        </Text>
                      </View>
                      {sharedById.has(e.id) ? (
                        <View style={styles.meta}>
                          <UsersRound size={13} color={theme.colors.textTertiary} />
                          <Text variant="caption" color="textTertiary">
                            {pluralize(sharedById.get(e.id)!.memberCount, 'member')}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <ChevronRight size={18} color={theme.colors.textTertiary} />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function JoinedEventCard({ event: e }: { event: SharedEventSummary }) {
  const theme = useTheme();
  const dates = formatEventDates(e.startsOn, e.endsOn);
  return (
    <Card
      onPress={() => router.push({ pathname: '/events/shared/[id]', params: { id: e.eventId } })}
      accessibilityLabel={`${e.name}, joined event organized by ${e.ownerName}, ${pluralize(e.contactCount, 'shared contact')}`}
    >
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: theme.colors.infoSoft }]}>
          <UsersRound size={20} color={theme.colors.info} />
        </View>
        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
              {e.name}
            </Text>
            <Badge label="Joined" tone="info" />
          </View>
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {[dates, e.ownerName ? `by ${e.ownerName}` : ''].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.metaRow}>
            <View style={styles.meta}>
              <UsersRound size={13} color={theme.colors.textTertiary} />
              <Text variant="caption" color="textTertiary">
                {pluralize(e.memberCount, 'member')}
              </Text>
            </View>
            <View style={styles.meta}>
              <Users size={13} color={theme.colors.textTertiary} />
              <Text variant="caption" color="textTertiary">
                {pluralize(e.contactCount, 'shared contact')}
              </Text>
            </View>
          </View>
        </View>
        <ChevronRight size={18} color={theme.colors.textTertiary} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: 18, marginTop: 2 },
  section: { marginBottom: 18 },
  headerActions: { flexDirection: 'row', gap: 8 },
  list: { gap: 12 },
  flex: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 2, flexWrap: 'wrap' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '70%' },
});
