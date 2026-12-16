import { useLocalSearchParams } from 'expo-router';
import { Bell, CalendarClock, TrendingUp, UsersRound } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  GroupLabel,
  ListGroup,
  Screen,
  ScreenHeader,
  Text,
  TextField,
  ToggleRow,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { MODAL_EDGES, useContact } from '@/features/contacts/hooks';
import { cachedSharedEvents, isUuid } from '@/features/events/shared/api';
import { useContactFollowUps, useSharedFollowUps } from '@/features/followups/hooks';
import { recordContactFollowUp, recordTeamFollowUp } from '@/features/followups/service';
import { followUpStatusMeta, selectableStatuses, suggestedLeadStatus, type FollowUpStatus } from '@/features/followups/status';
import { LEAD_STATUS_LABELS } from '@/features/leads/status';
import { DateTimeField } from '@/features/reminders/components/DateTimeField';
import { daysFromNowAt, formatDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const NEXT_OPTIONS = [
  { key: 'none', label: 'None', days: null },
  { key: 'tomorrow', label: 'Tomorrow', days: 1 },
  { key: '3d', label: 'In 3 days', days: 3 },
  { key: '1w', label: 'Next week', days: 7 },
  { key: '2w', label: 'In 2 weeks', days: 14 },
  { key: '1m', label: 'In a month', days: 30 },
] as const;

/**
 * Records one follow-up: what happened, when, notes and the next planned
 * date. For the user's own contact (`contactId`) the history is private; for
 * a card shared with an event (`eventId` + `sharedContactId`) it is visible
 * to the event's members, and the server records who made it.
 */
export default function RecordFollowUpScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ contactId?: string; eventId?: string; sharedContactId?: string; name?: string }>();
  const contactId = typeof params.contactId === 'string' ? params.contactId : '';
  const eventId = typeof params.eventId === 'string' && isUuid(params.eventId) ? params.eventId : null;
  const sharedContactId = typeof params.sharedContactId === 'string' ? params.sharedContactId : '';
  const team = !!eventId && !!sharedContactId;
  const reminderHour = useSettingsStore((s) => s.reminderHour);

  const { data: contact } = useContact(team ? undefined : contactId);
  const own = useContactFollowUps(team ? '' : contactId);
  const shared = useSharedFollowUps(team ? eventId : null, team ? sharedContactId : '');
  const current = team ? shared.current : own.current;
  const known = team ? shared.records : own.records;

  const [eventName, setEventName] = useState('');
  useEffect(() => {
    if (!eventId) return;
    void cachedSharedEvents().then((list) => setEventName(list.find((e) => e.eventId === eventId)?.name ?? ''));
  }, [eventId]);

  const [status, setStatus] = useState<FollowUpStatus | null>(null);
  const [notes, setNotes] = useState('');
  const [when, setWhen] = useState(() => new Date());
  const [nextKey, setNextKey] = useState<string>('none');
  const [next, setNext] = useState<Date | null>(null);
  const [remind, setRemind] = useState(true);
  const [updateLead, setUpdateLead] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const name = team ? (params.name ?? '').slice(0, 120) : contact ? displayName(contact) : '';
  const leadSuggestion = useMemo(
    () => (!team && contact && status ? suggestedLeadStatus(status, contact.leadStatus) : null),
    [team, contact, status],
  );
  const statuses = selectableStatuses();
  const meta = status ? followUpStatusMeta(status) : null;

  const pickStatus = (s: FollowUpStatus) => {
    setStatus(s);
    setError(null);
    // "Follow-up required" almost always comes with a date: suggest one.
    if (s === 'follow_up_required' && !next) {
      setNextKey('3d');
      setNext(daysFromNowAt(3, reminderHour));
    }
  };

  const pickNext = (key: string, days: number | null) => {
    setNextKey(key);
    setNext(days === null ? null : daysFromNowAt(days, reminderHour));
  };

  const save = async () => {
    if (!status) {
      setError('Choose the outcome of this follow-up.');
      return;
    }
    if (when.getTime() > Date.now() + 60_000) {
      setError('The follow-up date cannot be in the future. Use "Next follow-up" to plan one.');
      return;
    }
    if (next && next.getTime() <= when.getTime()) {
      setError('The next follow-up must be after this one.');
      return;
    }
    setSaving(true);
    try {
      const input = { status, notes, followedUpAt: when, nextFollowUpAt: next, remind: remind && !!next };
      const res = team
        ? await recordTeamFollowUp(eventId!, sharedContactId, known, { contactName: name, eventName }, input)
        : await recordContactFollowUp(contactId, name, { ...input, updateLeadTo: updateLead ? leadSuggestion : null });
      haptics.success();
      const parts = [`Follow-up recorded · ${followUpStatusMeta(status).label}`];
      if (res.leadStatusChanged && leadSuggestion) parts.push(`lead stage: ${LEAD_STATUS_LABELS[leadSuggestion]}`);
      if (res.reminderId) parts.push(res.notified ? 'reminder set' : 'reminder saved (notifications are off)');
      toast.success(parts.join(' · '));
      goBack(team ? `/events/shared/contact/${sharedContactId}` : `/contact/${contactId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the follow-up');
    } finally {
      setSaving(false);
    }
  };

  if (!team && !contactId) {
    return (
      <Screen edges={MODAL_EDGES} header={<ScreenHeader title="Record follow-up" back="close" />}>
        <EmptyState icon={CalendarClock} title="Nothing to follow up" message="Open a contact to record a follow-up." />
      </Screen>
    );
  }
  if (team && shared.access === 'no-access') {
    return (
      <Screen edges={MODAL_EDGES} header={<ScreenHeader title="Record follow-up" back="close" />}>
        <EmptyState
          icon={UsersRound}
          title="Not available"
          message="You are no longer a member of this event, so you can't follow up on its cards."
        />
      </Screen>
    );
  }

  return (
    <Screen
      edges={MODAL_EDGES}
      keyboard
      header={<ScreenHeader title="Record follow-up" subtitle={name || undefined} back="close" />}
      footer={<Button label="Save follow-up" onPress={() => void save()} loading={saving} fullWidth size="lg" />}
    >
      <View style={styles.form}>
        {team ? (
          <View style={[styles.scope, { backgroundColor: theme.colors.infoSoft, borderRadius: theme.radii.md }]}>
            <UsersRound size={15} color={theme.colors.info} />
            <Text variant="caption" style={[styles.flex, { color: theme.colors.info }]}>
              Shared with the members of {eventName || 'this event'}. Your name is added to the record.
            </Text>
          </View>
        ) : null}

        <View>
          <GroupLabel title="Outcome" />
          <Text variant="caption" color="textSecondary" style={styles.hint}>
            Currently: {followUpStatusMeta(current.status).label}
          </Text>
          <View style={styles.chips}>
            {statuses.map((s) => (
              <Chip
                key={s.key}
                label={s.label}
                icon={s.icon}
                selected={status === s.key}
                onPress={() => pickStatus(s.key)}
                accessibilityLabel={`${s.label}. ${s.hint}`}
              />
            ))}
          </View>
          {meta?.hint ? (
            <Text variant="caption" color="textSecondary" style={styles.hint}>
              {meta.hint}
            </Text>
          ) : null}
        </View>

        <DateTimeField label="When did you follow up?" value={when} onChange={(d) => d && setWhen(d)} />

        <TextField
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={4000}
          placeholder="What was discussed, what was agreed"
        />

        <View>
          <GroupLabel title="Next follow-up" />
          <View style={styles.chips}>
            {NEXT_OPTIONS.map((o) => (
              <Chip key={o.key} label={o.label} selected={nextKey === o.key} onPress={() => pickNext(o.key, o.days)} />
            ))}
          </View>
          <DateTimeField
            label="Date & time"
            value={next}
            onChange={(d) => {
              setNext(d);
              setNextKey(d ? 'custom' : 'none');
            }}
            minimumDate={new Date()}
            clearable
            placeholder="No next follow-up"
          />
        </View>

        {next || leadSuggestion ? (
          <ListGroup>
            {next ? (
              <ToggleRow
                title="Remind me"
                subtitle={`A personal reminder on ${formatDay(next)}`}
                icon={Bell}
                value={remind}
                onValueChange={setRemind}
              />
            ) : null}
            {leadSuggestion && contact ? (
              <ToggleRow
                title={`Move lead stage to ${LEAD_STATUS_LABELS[leadSuggestion]}`}
                subtitle={`Currently ${LEAD_STATUS_LABELS[contact.leadStatus]}`}
                icon={TrendingUp}
                value={updateLead}
                onValueChange={setUpdateLead}
              />
            ) : null}
          </ListGroup>
        ) : null}

        {error ? (
          <Text variant="footnote" color="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 22, paddingTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  hint: { marginBottom: 8, paddingHorizontal: 2 },
  scope: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  flex: { flex: 1 },
});
