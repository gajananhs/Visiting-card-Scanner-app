import { router, useLocalSearchParams } from 'expo-router';
import {
  CalendarDays,
  FileDown,
  MapPin,
  MoreHorizontal,
  Radio,
  ScanLine,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  GroupLabel,
  IconButton,
  ListGroup,
  ListRow,
  ScalePressable,
  Screen,
  ScreenHeader,
  Text,
  ToggleRow,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { contactsRepo, eventsRepo } from '@/db';
import { LEAD_LABELS } from '@/features/contacts/labels';
import { exportContacts } from '@/features/data/exportService';
import { countByLead, filterByLead, formatEventDates, type LeadFilter } from '@/features/events/format';
import { ContactPickerSheet } from '@/features/reminders/components/ContactPickerSheet';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { displayName, pluralize } from '@/lib/strings';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useScanStore } from '@/stores/scanStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme, type Theme } from '@/theme';
import type { ContactListItem, LeadRating } from '@/types/models';

const FILTERS: { value: LeadFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'hot', label: 'Hot' },
  { value: 'warm', label: 'Warm' },
  { value: 'cold', label: 'Cold' },
  { value: 'unrated', label: 'Unrated' },
];

function leadColor(theme: Theme, rating: LeadRating | null): { fg: string; bg: string } {
  if (rating === 'hot') return { fg: theme.colors.danger, bg: theme.colors.dangerSoft };
  if (rating === 'warm') return { fg: theme.colors.warning, bg: theme.colors.warningSoft };
  if (rating === 'cold') return { fg: theme.colors.info, bg: theme.colors.infoSoft };
  return { fg: theme.colors.textTertiary, bg: theme.colors.surfaceMuted };
}

export default function EventDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const setSetting = useSettingsStore((s) => s.set);
  const [filter, setFilter] = useState<LeadFilter>('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data: event, loading } = useLiveQuery(() => eventsRepo.getEvent(id), [id], ['networking_events']);
  const { data: contacts } = useLiveQuery(
    () => contactsRepo.listContacts({ eventId: id, sort: 'recent' }),
    [id],
    ['contacts', 'event_contacts', 'contact_tags', 'contact_card_images'],
  );

  const all = contacts ?? [];
  const counts = countByLead(all);
  const visible = filterByLead(all, filter);
  const active = activeEventId === id;

  if (!loading && !event) {
    return (
      <Screen header={<ScreenHeader title="Event" />}>
        <EmptyState icon={CalendarDays} title="Event not found" message="It may have been deleted on another device." />
      </Screen>
    );
  }

  const startScanning = () => {
    setSetting('activeEventId', id);
    useScanStore.getState().start({ eventId: id, batch: true });
    router.push('/scan/camera');
  };

  const rate = async (c: ContactListItem) => {
    const choice = await actionSheet({
      title: `Rate ${displayName(c)}`,
      message: 'How promising is this lead?',
      options: [
        { label: 'Hot', value: 'hot', description: 'Ready to talk business' },
        { label: 'Warm', value: 'warm', description: 'Interested, needs nurturing' },
        { label: 'Cold', value: 'cold', description: 'Low priority' },
        ...(c.leadRating ? [{ label: 'Clear rating', value: 'clear' }] : []),
      ],
    });
    if (!choice) return;
    haptics.selection();
    await contactsRepo.setLeadRating(c.id, choice === 'clear' ? null : (choice as LeadRating));
  };

  const contactMenu = async (c: ContactListItem) => {
    const choice = await actionSheet({
      title: displayName(c),
      options: [
        { label: 'Open contact', value: 'open' },
        { label: 'Set lead rating', value: 'rate' },
        { label: 'Remove from event', value: 'remove', destructive: true },
      ],
    });
    if (choice === 'open') router.push({ pathname: '/contact/[id]', params: { id: c.id } });
    if (choice === 'rate') await rate(c);
    if (choice === 'remove') {
      await eventsRepo.removeContactFromEvent(id, c.id);
      toast.show(`${displayName(c)} removed from the event`);
    }
  };

  const menu = async () => {
    const choice = await actionSheet({
      options: [
        { label: 'Edit event', value: 'edit' },
        { label: 'Delete event', value: 'delete', destructive: true, description: 'Contacts are kept' },
      ],
    });
    if (choice === 'edit') router.push({ pathname: '/events/edit', params: { id } });
    if (choice === 'delete') {
      const ok = await confirm({
        title: 'Delete this event?',
        message: 'The event and its lead list are removed. The contacts themselves stay in your address book.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!ok) return;
      await eventsRepo.deleteEvent(id);
      if (active) setSetting('activeEventId', null);
      toast.show('Event deleted');
      goBack('/events');
    }
  };

  const exportLeads = async () => {
    if (!event) return;
    setExporting(true);
    try {
      const n = await exportContacts('csv', {
        contacts: visible,
        fileBase: `${event.name}${filter !== 'all' ? `-${filter}` : ''}-leads`,
      });
      toast.success(`Exported ${pluralize(n, 'lead')}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const dates = event ? formatEventDates(event.startsOn, event.endsOn) : '';

  return (
    <Screen
      header={
        <ScreenHeader
          title={event?.name ?? ''}
          right={<IconButton icon={MoreHorizontal} accessibilityLabel="Event options" onPress={() => void menu()} />}
        />
      }
    >
      {event ? (
        <View style={styles.root}>
          <View style={styles.hero}>
            <Text variant="title2" accessibilityRole="header">
              {event.name}
            </Text>
            <View style={styles.metaRow}>
              {dates ? (
                <View style={styles.meta}>
                  <CalendarDays size={14} color={theme.colors.textSecondary} />
                  <Text variant="footnote" color="textSecondary">
                    {dates}
                  </Text>
                </View>
              ) : null}
              {event.location ? (
                <View style={styles.meta}>
                  <MapPin size={14} color={theme.colors.textSecondary} />
                  <Text variant="footnote" color="textSecondary">
                    {event.location}
                  </Text>
                </View>
              ) : null}
            </View>
            {event.description ? (
              <Text variant="subhead" color="textSecondary" style={styles.description}>
                {event.description}
              </Text>
            ) : null}
          </View>

          <Card padded={false} style={active ? { borderColor: theme.colors.accent } : undefined}>
            <ToggleRow
              title="Event mode"
              subtitle={active ? 'New scans are added to this event' : 'Add every new scan to this event'}
              icon={Radio}
              value={active}
              onValueChange={(on) => {
                haptics.selection();
                setSetting('activeEventId', on ? id : null);
              }}
            />
          </Card>

          <Button label="Scan cards at this event" icon={ScanLine} variant="accent" size="lg" fullWidth onPress={startScanning} />

          <View style={styles.stats}>
            {(['hot', 'warm', 'cold'] as const).map((r) => {
              const col = leadColor(theme, r);
              return (
                <View key={r} style={[styles.stat, { backgroundColor: col.bg, borderRadius: theme.radii.lg }]}>
                  <Text variant="title2" style={{ color: col.fg }} tabular>
                    {counts[r]}
                  </Text>
                  <Text variant="caption" weight="semibold" style={{ color: col.fg }}>
                    {LEAD_LABELS[r]}
                  </Text>
                </View>
              );
            })}
          </View>

          <View>
            <View style={styles.sectionHead}>
              <GroupLabel title={`Contacts · ${counts.all}`} style={styles.noMargin} />
              <Button label="Add existing" icon={UserPlus} size="sm" variant="ghost" onPress={() => setPickerOpen(true)} />
            </View>
            <View style={styles.filters}>
              {FILTERS.map((f) => (
                <Chip
                  key={f.value}
                  label={`${f.label} ${counts[f.value]}`}
                  selected={filter === f.value}
                  onPress={() => setFilter(f.value)}
                  size="sm"
                />
              ))}
            </View>
            {visible.length === 0 ? (
              <EmptyState
                compact
                icon={Users}
                title={all.length === 0 ? 'No contacts yet' : 'No contacts with this rating'}
                message={all.length === 0 ? 'Scan cards at the event, or add contacts you already have.' : undefined}
              />
            ) : (
              <ListGroup>
                {visible.map((c) => {
                  const col = leadColor(theme, c.leadRating);
                  return (
                    <ListRow
                      key={c.id}
                      title={displayName(c)}
                      subtitle={[c.jobTitle, c.company].filter(Boolean).join(' · ') || undefined}
                      leading={<Avatar name={displayName(c)} uri={c.avatarUri ?? c.thumbnailUri} size={38} />}
                      onPress={() => router.push({ pathname: '/contact/[id]', params: { id: c.id } })}
                      onLongPress={() => void contactMenu(c)}
                      accessibilityHint="Long press for more options"
                      trailing={
                        <ScalePressable
                          onPress={() => void rate(c)}
                          haptic="selection"
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Lead rating: ${c.leadRating ? LEAD_LABELS[c.leadRating] : 'not rated'}. Change`}
                          style={[styles.lead, { backgroundColor: col.bg }]}
                        >
                          <Text variant="caption" weight="semibold" style={{ color: col.fg }}>
                            {c.leadRating ? LEAD_LABELS[c.leadRating] : 'Rate'}
                          </Text>
                        </ScalePressable>
                      }
                    />
                  );
                })}
              </ListGroup>
            )}
          </View>

          {all.length > 0 ? (
            <Button
              label={filter === 'all' ? 'Export leads (CSV)' : `Export ${filter} leads (CSV)`}
              icon={FileDown}
              variant="secondary"
              fullWidth
              loading={exporting}
              onPress={() => void exportLeads()}
            />
          ) : null}
        </View>
      ) : null}

      <ContactPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Add contacts to this event"
        multiple
        selectedIds={all.map((c) => c.id)}
        onSelect={(c) => {
          if (all.some((x) => x.id === c.id)) void eventsRepo.removeContactFromEvent(id, c.id);
          else void eventsRepo.addContactToEvent(id, c.id);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18, paddingTop: 4 },
  hero: { gap: 6 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  description: { marginTop: 4 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 14, gap: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  noMargin: { marginBottom: 0, marginTop: 0 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  lead: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, minWidth: 52, alignItems: 'center' },
});
