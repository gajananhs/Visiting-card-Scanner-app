import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Clock, MapPin, QrCode, ShieldAlert, User, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { EventQrScanner } from '@/features/events/components/EventQrScanner';
import { formatEventDates, formatEventTimes } from '@/features/events/format';
import { acceptInvitation, previewInvitation, SharedEventError } from '@/features/events/shared/api';
import { parseInviteToken } from '@/features/events/shared/invite';
import type { InvitationPreview } from '@/features/events/shared/types';
import { haptics } from '@/lib/haptics';
import { pluralize } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const STATUS_TEXT: Record<string, { title: string; message: string }> = {
  invalid: { title: 'Invitation not found', message: 'This invitation link or code is not valid. Ask the organizer to send a new one.' },
  expired: { title: 'Invitation expired', message: 'This invitation has expired. Ask the organizer for a new one.' },
  revoked: { title: 'Invitation revoked', message: 'The organizer has withdrawn this invitation.' },
  used_up: { title: 'Invitation already used', message: 'This invitation has been used the maximum number of times.' },
  removed: {
    title: 'You were removed from this event',
    message: 'The organizer removed you after this invitation was created. Ask them for a new invitation.',
  },
};

/**
 * Join an event from an invitation. Scanning a QR code or opening a link only
 * shows what the invitation is for; the user must tap Accept to join.
 */
export default function JoinEventScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ token?: string }>();
  const [token, setToken] = useState<string | null>(() => (params.token ? parseInviteToken(String(params.token)) : null));
  const [pasted, setPasted] = useState('');
  const [scanning, setScanning] = useState(false);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [accepting, setAccepting] = useState(false);
  const loading = !!token && !preview && !error;

  useEffect(() => {
    if (!token) return;
    let alive = true;
    previewInvitation(token).then(
      (p) => {
        if (alive) setPreview(p);
      },
      (e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : "Couldn't open the invitation.");
      },
    );
    return () => {
      alive = false;
    };
  }, [token, attempt]);

  const reload = () => {
    setPreview(null);
    setError(null);
    setAttempt((n) => n + 1);
  };

  const applyCode = (raw: string) => {
    const t = parseInviteToken(raw);
    if (!t) {
      haptics.error();
      toast.error("That isn't an Event Card Scanner invitation.");
      return;
    }
    setPreview(null);
    setError(null);
    setToken(t);
  };

  const accept = async () => {
    if (!token) return;
    setAccepting(true);
    try {
      const eventId = await acceptInvitation(token);
      haptics.success();
      toast.success('You joined the event');
      router.replace({ pathname: '/events/shared/[id]', params: { id: eventId } });
    } catch (e) {
      haptics.error();
      toast.error(e instanceof SharedEventError || e instanceof Error ? e.message : "Couldn't join the event.");
      setAccepting(false);
      reload();
    }
  };

  const decline = () => {
    toast.show('Invitation declined. Nothing was changed.');
    goBack('/events');
  };

  const header = <ScreenHeader variant="inline" title="Join event" />;

  if (!token) {
    return (
      <Screen header={header} keyboard>
        <View style={styles.body}>
          <Text variant="subhead" color="textSecondary">
            Scan the invitation QR code the organizer shows you, or paste the link or code they sent. You&apos;ll see the
            event first and decide whether to join.
          </Text>
          <Button label="Scan invitation QR code" icon={QrCode} variant="accent" size="lg" fullWidth onPress={() => setScanning(true)} />
          <Card style={styles.gap}>
            <TextField
              label="Invitation link or code"
              value={pasted}
              onChangeText={setPasted}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="tessera://events/join?token=…"
              testID="invite-code-input"
            />
            <Button label="Continue" variant="secondary" disabled={!pasted.trim()} onPress={() => applyCode(pasted)} testID="invite-code-continue" />
          </Card>
        </View>
        <EventQrScanner
          visible={scanning}
          onClose={() => setScanning(false)}
          onScanned={(data) => {
            setScanning(false);
            applyCode(data);
          }}
        />
      </Screen>
    );
  }

  if (loading || (!preview && !error)) {
    return (
      <Screen header={header}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent} />
          <Text variant="subhead" color="textSecondary">
            Checking the invitation…
          </Text>
        </View>
      </Screen>
    );
  }

  if (error || !preview) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={ShieldAlert}
          title="Couldn't check the invitation"
          message={error ?? 'Please try again.'}
          actionLabel="Try again"
          onAction={reload}
        />
      </Screen>
    );
  }

  if (preview.status !== 'valid' && preview.status !== 'member' && preview.status !== 'owner') {
    const t = STATUS_TEXT[preview.status] ?? STATUS_TEXT.invalid;
    return (
      <Screen header={header}>
        <EmptyState icon={ShieldAlert} title={t.title} message={t.message} actionLabel="Back to events" onAction={() => goBack('/events')} />
      </Screen>
    );
  }

  const ev = preview.event;
  const dates = formatEventDates(ev.startsOn, ev.endsOn);
  const times = formatEventTimes(ev.startTime, ev.endTime);
  const place = [ev.location, ev.city].filter(Boolean).join(', ');
  const already = preview.status !== 'valid';

  return (
    <Screen
      header={header}
      footer={
        already ? (
          <Button
            label="Open event"
            variant="accent"
            size="lg"
            fullWidth
            onPress={() => router.replace({ pathname: '/events/shared/[id]', params: { id: ev.id } })}
          />
        ) : (
          <View style={styles.footer}>
            <Button label="Decline" variant="secondary" onPress={decline} style={styles.flex} testID="decline-invite" />
            <Button
              label="Accept & join"
              variant="accent"
              onPress={() => void accept()}
              loading={accepting}
              style={styles.flex}
              testID="accept-invite"
            />
          </View>
        )
      }
    >
      <View style={styles.body}>
        <Text variant="overline" color="textTertiary">
          {already ? (preview.status === 'owner' ? 'Your event' : 'You are already a member') : 'You are invited to'}
        </Text>
        <Text variant="title2" accessibilityRole="header">
          {ev.name}
        </Text>
        <Card style={styles.gap}>
          {dates ? <Meta icon={CalendarDays} text={dates} /> : null}
          {times ? <Meta icon={Clock} text={times} /> : null}
          {place ? <Meta icon={MapPin} text={place} /> : null}
          {ev.address ? <Meta icon={MapPin} text={ev.address} /> : null}
          <Meta icon={User} text={`Organized by ${preview.ownerName || ev.organizer || 'the event owner'}`} />
          {ev.organizer && preview.ownerName && ev.organizer !== preview.ownerName ? <Meta icon={User} text={ev.organizer} /> : null}
          <Meta icon={Users} text={pluralize(preview.memberCount, 'member')} />
        </Card>
        {ev.description ? (
          <Text variant="subhead" color="textSecondary">
            {ev.description}
          </Text>
        ) : null}
        {!already ? (
          <Card style={[styles.gap, { backgroundColor: theme.colors.surfaceMuted }]}>
            <Text variant="footnote" weight="semibold">
              If you join
            </Text>
            <Text variant="footnote" color="textSecondary">
              • Members see the business cards shared with this event and who scanned them.{'\n'}• Cards you scan for this
              event are shared with all members. Your other contacts stay private.{'\n'}• Your notes are only ever visible to
              you.{'\n'}• Members see your name. You can leave the event at any time.
            </Text>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

function Meta({ icon: Icon, text }: { icon: typeof MapPin; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.meta}>
      <Icon size={16} color={theme.colors.textSecondary} />
      <Text variant="subhead" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingTop: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 80 },
  gap: { gap: 10 },
  meta: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
});
