import { router } from 'expo-router';
import { CalendarDays, ChevronRight, MapPin, Plus, Radio, Users } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, EmptyState, IconButton, Screen, ScreenHeader, Skeleton, Text } from '@/components/ui';
import { eventsRepo } from '@/db';
import { formatEventDates } from '@/features/events/format';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme';

export default function EventsScreen() {
  const theme = useTheme();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const { data, loading } = useLiveQuery(() => eventsRepo.listEvents(), [], ['networking_events', 'event_contacts', 'contacts']);
  const events = data ?? [];

  return (
    <Screen
      header={
        <ScreenHeader
          title="Events"
          right={
            <IconButton
              icon={Plus}
              variant="accent"
              size={38}
              accessibilityLabel="New event"
              onPress={() => router.push('/events/edit')}
            />
          }
        />
      }
    >
      <Text variant="subhead" color="textSecondary" style={styles.intro}>
        Group the people you meet at conferences, expos and meetups. In event mode every card you scan is added to the
        event, ready to rate and export as leads.
      </Text>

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
          message="Create an event before you head to a conference, then scan cards in quick succession."
          actionLabel="Create an event"
          onAction={() => router.push('/events/edit')}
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

const styles = StyleSheet.create({
  intro: { marginBottom: 18, marginTop: 2 },
  list: { gap: 12 },
  flex: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 2, flexWrap: 'wrap' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '70%' },
});
