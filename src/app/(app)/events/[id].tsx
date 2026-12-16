import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Building,
  CalendarDays,
  Check,
  Clock,
  Globe,
  Link2,
  Mail,
  Phone,
  User,
  FileDown,
  MapPin,
  MoreHorizontal,
  Radio,
  ScanLine,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react-native';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import {
  Avatar,
  Badge,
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
import { contactsRepo, eventsRepo, notesRepo } from '@/db';
import { NotesList } from '@/features/contacts/components/NotesList';
import { LEAD_LABELS } from '@/features/contacts/labels';
import { EXPORT_FORMAT_LABELS, type ExportFormat } from '@/features/data/exportModel';
import { exportContacts } from '@/features/data/exportService';
import { countByLead, filterByLead, formatEventDates, formatEventTimes, type LeadFilter } from '@/features/events/format';
import { confirmOpenLink, linkHost } from '@/features/events/links';
import { useSharedEvents } from '@/features/events/shared/hooks';
import { LeadStatusBadge, pickLeadStatus } from '@/features/leads/components/LeadPanel';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { followUpStatusMeta } from '@/features/followups/status';
import { LEAD_STATUS_LABELS, countByStatus } from '@/features/leads/status';
import { ContactPickerSheet } from '@/features/reminders/components/ContactPickerSheet';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { formatDateTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { displayName, pluralize } from '@/lib/strings';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useScanStore } from '@/stores/scanStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { ContactListItem, LeadRating, LeadStatus } from '@/types/models';

const FILTERS: { value: LeadFilter; label: string }[] = [
  { value: 'all', label: 'Any priority' },
  { value: 'hot', label: LEAD_LABELS.hot },
  { value: 'warm', label: LEAD_LABELS.warm },
  { value: 'cold', label: LEAD_LABELS.cold },
  { value: 'unrated', label: 'Not set' },
];

/** Dashboard tiles; tapping one filters the list to that status. */
const DASHBOARD: LeadStatus[] = ['new', 'contacted', 'interested', 'qualified', 'converted'];

export default function EventDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const setSetting = useSettingsStore((s) => s.set);
  const [filter, setFilter] = useState<LeadFilter>('all');
  const [statusFilter, setStatusFilter] = useState<LeadStatus | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data: event, loading } = useLiveQuery(() => eventsRepo.getEvent(id), [id], ['networking_events']);
  const team = useSharedEvents().events.find((e) => e.eventId === id) ?? null;
  const { data: contacts } = useLiveQuery(
    () => contactsRepo.listContacts({ eventId: id, sort: 'recent' }),
    [id],
    ['contacts', 'event_contacts', 'contact_tags', 'contact_card_images', 'contact_follow_ups'],
  );

  const { data: followUps } = useLiveQuery(
    () => eventsRepo.eventFollowUpStats(id),
    [id],
    ['follow_up_reminders', 'event_contacts', 'contacts'],
  );

  const { data: eventNotes = [] } = useLiveQuery(() => notesRepo.notesForEvent(id), [id], ['contact_notes']);
  const { data: captured } = useLiveQuery(() => eventsRepo.eventCaptureTimes(id), [id], ['event_contacts']);
  const [showAllNotes, setShowAllNotes] = useState(false);

  const all = contacts ?? [];
  const counts = countByLead(all);
  // Private follow-up history of the user's own contacts at this event.
  const followedUp = all.filter((c) => c.followUpStatus).length;
  const wonCount = all.filter((c) => c.followUpStatus === 'lead' || c.followUpStatus === 'customer').length;
  const statusCounts = countByStatus(all);
  const visible = filterByLead(all, filter).filter((c) => !statusFilter || c.leadStatus === statusFilter);
  const chosen = visible.filter((c) => selected.has(c.id));
  const toggleSelected = (cid: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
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
    // Once the event is shared with a team, scans here are shared with it too.
    useScanStore.getState().start({ eventId: id, batch: true, sharedEvent: team ? { id, name: team.name } : null });
    router.push('/scan/camera');
  };


  const addVisitor = async () => {
    const choice = await actionSheet({
      title: 'Add a visitor',
      options: [
        { label: 'Enter details manually', value: 'manual', description: 'For someone without a card' },
        { label: 'Choose existing contacts', value: 'existing' },
      ],
    });
    if (choice === 'manual') router.push({ pathname: '/contact/new', params: { eventId: id } });
    else if (choice === 'existing') setPickerOpen(true);
  };
  const rate = async (c: ContactListItem) => {
    const choice = await actionSheet({
      title: `Priority for ${displayName(c)}`,
      message: 'How promising is this lead?',
      options: [
        { label: LEAD_LABELS.hot, value: 'hot', description: 'Ready to talk business' },
        { label: LEAD_LABELS.warm, value: 'warm', description: 'Interested, needs nurturing' },
        { label: LEAD_LABELS.cold, value: 'cold', description: 'Low priority' },
        ...(c.leadRating ? [{ label: 'Clear priority', value: 'clear' }] : []),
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
        { label: 'Record follow-up', value: 'followup', description: c.followUpStatus ? followUpStatusMeta(c.followUpStatus).label : 'Pending' },
        { label: 'Add note', value: 'note', description: 'Linked to this event' },
        { label: 'Record voice note', value: 'voice' },
        { label: 'Set status', value: 'status', description: LEAD_STATUS_LABELS[c.leadStatus] },
        { label: 'Set priority', value: 'rate' },
        { label: 'Remove from event', value: 'remove', destructive: true },
      ],
    });
    if (choice === 'open') router.push({ pathname: '/contact/[id]', params: { id: c.id } });
    if (choice === 'followup') router.push({ pathname: '/follow-up/new', params: { contactId: c.id } });
    if (choice === 'note') router.push({ pathname: '/contact/[id]/note', params: { id: c.id, eventId: id } });
    if (choice === 'voice') router.push({ pathname: '/contact/[id]/note', params: { id: c.id, eventId: id, kind: 'voice' } });
    if (choice === 'status') await pickLeadStatus(c.id, c.leadStatus);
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

  const exportLeads = async (only?: ContactListItem[]) => {
    if (!event) return;
    const list = only ?? visible;
    const format = (await actionSheet({
      title: only ? `Export ${pluralize(list.length, 'selected lead')}` : `Export ${pluralize(list.length, 'lead')}`,
      message: 'Includes status, priority, deal value, follow-ups and notes. Your personal event notes are not exported.',
      options: (['xlsx', 'csv', 'vcf'] as ExportFormat[]).map((f) => ({
        label: EXPORT_FORMAT_LABELS[f],
        value: f,
        description:
          f === 'xlsx' ? 'Leads, notes & activity, event summary' : f === 'csv' ? 'One sheet, any CRM' : 'Contact cards only',
      })),
    })) as ExportFormat | null;
    if (!format) return;
    setExporting(true);
    try {
      const filtered = filter !== 'all' || statusFilter;
      const n = await exportContacts(format, {
        contacts: list,
        eventId: id,
        fileBase: `${event.name}${only ? '-selected' : filtered ? '-filtered' : ''}-leads`,
      });
      toast.success(`Exported ${pluralize(n, 'lead')}`);
      if (only) {
        setSelecting(false);
        setSelected(new Set());
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const dates = event ? formatEventDates(event.startsOn, event.endsOn) : '';
  const times = event ? formatEventTimes(event.startTime, event.endTime) : '';
  const place = event ? [event.location, event.city].filter(Boolean).join(', ') : '';
  const hasDetails = Boolean(
    event && (event.address || event.registrationUrl || event.website || event.contactPhone || event.contactEmail || event.posterLocalUri),
  );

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
              {times ? (
                <View style={styles.meta}>
                  <Clock size={14} color={theme.colors.textSecondary} />
                  <Text variant="footnote" color="textSecondary">
                    {times}
                  </Text>
                </View>
              ) : null}
              {place ? (
                <View style={styles.meta}>
                  <MapPin size={14} color={theme.colors.textSecondary} />
                  <Text variant="footnote" color="textSecondary">
                    {place}
                  </Text>
                </View>
              ) : null}
              {event.organizer ? (
                <View style={styles.meta}>
                  <User size={14} color={theme.colors.textSecondary} />
                  <Text variant="footnote" color="textSecondary">
                    {event.organizer}
                  </Text>
                </View>
              ) : null}
              {event.exhibition ? (
                <View style={styles.meta}>
                  <Building size={14} color={theme.colors.textSecondary} />
                  <Text variant="footnote" color="textSecondary">
                    {event.exhibition}
                  </Text>
                </View>
              ) : null}
              {event.category ? <Badge label={event.category} /> : null}
            </View>
            {event.description ? (
              <Text variant="subhead" color="textSecondary" style={styles.description}>
                {event.description}
              </Text>
            ) : null}
            {hasDetails ? (
              <ListGroup style={styles.details}>
                {event.address ? <ListRow title="Address" subtitle={event.address} icon={MapPin} numberOfLines={3} /> : null}
                {event.registrationUrl ? (
                  <ListRow
                    title="Registration"
                    subtitle={linkHost(event.registrationUrl)}
                    icon={Link2}
                    chevron
                    accessibilityHint="Shows the full link and asks before opening it"
                    onPress={() => void confirmOpenLink(event.registrationUrl)}
                  />
                ) : null}
                {event.website ? (
                  <ListRow
                    title="Website"
                    subtitle={linkHost(event.website)}
                    icon={Globe}
                    chevron
                    accessibilityHint="Shows the full link and asks before opening it"
                    onPress={() => void confirmOpenLink(event.website)}
                  />
                ) : null}
                {event.contactPhone ? (
                  <ListRow
                    title="Call organizer"
                    subtitle={event.contactPhone}
                    icon={Phone}
                    onPress={() => void Linking.openURL(`tel:${event.contactPhone.replace(/[^\d+]/g, '')}`).catch(() => toast.error("Couldn't start a call."))}
                  />
                ) : null}
                {event.contactEmail ? (
                  <ListRow
                    title="Email organizer"
                    subtitle={event.contactEmail}
                    icon={Mail}
                    onPress={() => void Linking.openURL(`mailto:${event.contactEmail}`).catch(() => toast.error("Couldn't open email."))}
                  />
                ) : null}
                {event.posterLocalUri ? (
                  <ListRow
                    title="Event poster"
                    leading={
                      <Image
                        source={{ uri: event.posterLocalUri }}
                        style={[styles.poster, { borderRadius: theme.radii.sm }]}
                        contentFit="cover"
                        accessibilityLabel="Event poster"
                      />
                    }
                    subtitle="Saved with this event"
                  />
                ) : null}
              </ListGroup>
            ) : null}
            {event.notes ? (
              <Card style={styles.notes}>
                <Text variant="caption" color="textTertiary">
                  Personal notes · not exported
                </Text>
                <Text variant="subhead" selectable>
                  {event.notes}
                </Text>
              </Card>
            ) : null}
          </View>

          <Card style={styles.team}>
            <View style={styles.teamHead}>
              <UsersRound size={18} color={theme.colors.info} />
              <Text variant="subhead" weight="semibold" style={styles.flex}>
                {team ? 'Team' : 'Collaborate with your team'}
              </Text>
            </View>
            {team ? (
              <ListRow
                title={`${pluralize(team.memberCount, 'member')} · ${pluralize(team.contactCount, 'shared contact')}`}
                subtitle="Shared contacts, members, activity and invitations"
                chevron
                onPress={() => router.push({ pathname: '/events/shared/[id]', params: { id } })}
                style={styles.teamRow}
              />
            ) : (
              <Text variant="footnote" color="textSecondary">
                Invite colleagues who use Event Card Scanner. Everyone can scan cards for this event and see them instantly.
                Your other contacts and notes stay private.
              </Text>
            )}
            <Button
              label="Invite Members"
              icon={UserPlus}
              variant="secondary"
              fullWidth
              onPress={() => router.push({ pathname: '/events/invite/[id]', params: { id } })}
              testID="invite-members"
            />
          </Card>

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

          <View accessibilityRole="summary">
            <GroupLabel title="Dashboard" />
            <View style={styles.grid}>
              <StatTile
                label="Total"
                value={statusCounts.all}
                selected={statusFilter === null}
                onPress={() => setStatusFilter(null)}
              />
              {DASHBOARD.map((st) => (
                <StatTile
                  key={st}
                  label={LEAD_STATUS_LABELS[st]}
                  value={statusCounts[st]}
                  selected={statusFilter === st}
                  onPress={() => setStatusFilter(statusFilter === st ? null : st)}
                />
              ))}
            </View>
            <Card style={styles.followUps}>
              <Text variant="subhead" weight="semibold">
                {pluralize(followUps?.pending ?? 0, 'pending follow-up')}
              </Text>
              {followUps?.overdue ? <Badge label={`${followUps.overdue} overdue`} tone="danger" /> : null}
              {statusCounts.proposal_sent ? (
                <Text variant="footnote" color="textSecondary">
                  {statusCounts.proposal_sent} proposals out
                </Text>
              ) : null}
              {all.length ? (
                <Text variant="footnote" color="textSecondary" style={styles.followUpLine}>
                  {followedUp} of {all.length} followed up
                  {wonCount ? ` · ${wonCount} converted` : ''}
                  {team ? ' · team progress is in the team dashboard' : ''}
                </Text>
              ) : null}
            </Card>
          </View>

          <View>
            <View style={styles.sectionHead}>
              <GroupLabel
                title={statusFilter ? `${LEAD_STATUS_LABELS[statusFilter]} · ${visible.length}` : `Contacts · ${counts.all}`}
                style={styles.noMargin}
              />
              <View style={styles.headActions}>
                {all.length ? (
                  <Button
                    label={selecting ? 'Done' : 'Select'}
                    size="sm"
                    variant="ghost"
                    onPress={() => {
                      setSelecting(!selecting);
                      setSelected(new Set());
                    }}
                  />
                ) : null}
                {!selecting ? (
                  <Button label="Add" icon={UserPlus} size="sm" variant="ghost" onPress={() => void addVisitor()} />
                ) : null}
              </View>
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
                title={all.length === 0 ? 'No contacts yet' : 'No contacts match these filters'}
                message={all.length === 0 ? 'Scan cards at the event, or add contacts you already have.' : undefined}
              />
            ) : (
              <ListGroup>
                {visible.map((c) => {
                  const isChosen = selected.has(c.id);
                  const at = captured?.get(c.id);
                  const sub = [
                    c.leadRating ? `${LEAD_LABELS[c.leadRating]} priority` : '',
                    c.company || c.jobTitle,
                    at ? `added ${formatDateTime(at)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <ListRow
                      key={c.id}
                      title={displayName(c)}
                      subtitle={sub || undefined}
                      leading={
                        selecting ? (
                          <View
                            style={[
                              styles.check,
                              {
                                borderColor: isChosen ? theme.colors.accent : theme.colors.borderStrong,
                                backgroundColor: isChosen ? theme.colors.accent : 'transparent',
                              },
                            ]}
                          >
                            {isChosen ? <Check size={14} color={theme.colors.onAccent} strokeWidth={3} /> : null}
                          </View>
                        ) : (
                          <Avatar name={displayName(c)} uri={c.avatarUri ?? c.thumbnailUri} size={38} />
                        )
                      }
                      onPress={() =>
                        selecting ? toggleSelected(c.id) : router.push({ pathname: '/contact/[id]', params: { id: c.id } })
                      }
                      onLongPress={selecting ? undefined : () => void contactMenu(c)}
                      accessibilityHint={selecting ? (isChosen ? 'Selected' : 'Not selected') : 'Long press for more options'}
                      trailing={
                        selecting ? undefined : (
                          <View style={styles.rowBadges}>
                            <ScalePressable
                              onPress={() => void pickLeadStatus(c.id, c.leadStatus)}
                              haptic="selection"
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`Status: ${LEAD_STATUS_LABELS[c.leadStatus]}. Change`}
                            >
                              <LeadStatusBadge status={c.leadStatus} />
                            </ScalePressable>
                            <FollowUpBadge status={c.followUpStatus} nextFollowUpAt={c.followUpNextAt} hidePending />
                          </View>
                        )
                      }
                    />
                  );
                })}
              </ListGroup>
            )}
          </View>

          {eventNotes.length ? (
            <View>
              <View style={styles.sectionHead}>
                <GroupLabel title={`Notes taken here · ${eventNotes.length}`} style={styles.noMargin} />
                {eventNotes.length > 3 ? (
                  <Button
                    label={showAllNotes ? 'Show fewer' : 'Show all'}
                    size="sm"
                    variant="ghost"
                    onPress={() => setShowAllNotes(!showAllNotes)}
                  />
                ) : null}
              </View>
              <NotesList
                notes={showAllNotes ? eventNotes : eventNotes.slice(0, 3)}
                about={(n) => {
                  const c = all.find((x) => x.id === n.contactId);
                  return c ? displayName(c) : 'Contact';
                }}
              />
            </View>
          ) : null}

          {selecting ? (
            <Button
              label={chosen.length ? `Export ${pluralize(chosen.length, 'selected lead')}` : 'Select leads to export'}
              icon={FileDown}
              variant="accent"
              fullWidth
              disabled={!chosen.length}
              loading={exporting}
              onPress={() => void exportLeads(chosen)}
            />
          ) : all.length > 0 ? (
            <Button
              label={visible.length === all.length ? 'Export leads' : `Export ${pluralize(visible.length, 'filtered lead')}`}
              icon={FileDown}
              variant="secondary"
              fullWidth
              disabled={!visible.length}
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

function StatTile({
  label,
  value,
  selected,
  onPress,
}: {
  label: string;
  value: number;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      haptic="selection"
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}: ${value}`}
      style={[
        styles.tile,
        {
          backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surface,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          borderRadius: theme.radii.lg,
        },
      ]}
    >
      <Text variant="title3" tabular color={selected ? 'accent' : 'text'}>
        {value}
      </Text>
      <Text variant="caption" color={selected ? 'accent' : 'textSecondary'} numberOfLines={1}>
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  team: { gap: 10 },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teamRow: { paddingHorizontal: 0 },
  flex: { flex: 1 },
  root: { gap: 18, paddingTop: 4 },
  hero: { gap: 6 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  description: { marginTop: 4 },
  details: { marginTop: 8 },
  poster: { width: 40, height: 54 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '31.5%', flexGrow: 1, alignItems: 'center', paddingVertical: 12, gap: 2, borderWidth: StyleSheet.hairlineWidth },
  followUpLine: { flexBasis: '100%' },
  rowBadges: { alignItems: 'flex-end', gap: 4 },
  followUps: { marginTop: 10, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  notes: { gap: 4, marginTop: 8 },
  headActions: { flexDirection: 'row', alignItems: 'center' },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  noMargin: { marginBottom: 0, marginTop: 0 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
});
