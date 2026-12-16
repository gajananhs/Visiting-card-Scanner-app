import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { Copy, Mail, MessageCircle, QrCode, Share2, ShieldCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Share, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, Card, Chip, Screen, ScreenHeader, Text } from '@/components/ui';
import { eventsRepo } from '@/db';
import { QRCode } from '@/features/cards/components/QRCode';
import { cachedSharedEvents, createOrReuseInvitation } from '@/features/events/shared/api';
import { cardSiteBase, inviteLink, inviteShareMessage } from '@/features/events/shared/invite';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { formatDateTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { requestSync } from '@/features/sync/syncService';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const EXPIRY = [
  { label: '1 day', hours: 24 },
  { label: '7 days', hours: 168 },
  { label: '30 days', hours: 720 },
];

/**
 * Invite Members: any member (the owner included) creates an invitation and
 * shows its QR code or shares the link. Invited people still have to accept.
 * The server keeps only the token's hash; the phone reuses the member's open
 * invitation instead of creating duplicates.
 */
export default function InviteMembersScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: event } = useLiveQuery(() => eventsRepo.getEvent(id), [id], ['networking_events']);
  const [hours, setHours] = useState(168);
  const [singleUse, setSingleUse] = useState(false);
  const [creating, setCreating] = useState(false);
  const [forceNew, setForceNew] = useState(false);
  const [invite, setInvite] = useState<{ token: string; expiresAt: string; reused: boolean } | null>(null);
  const [sharedName, setSharedName] = useState('');
  useEffect(() => {
    // Members don't have the event in their own list: take the name from the joined events.
    void cachedSharedEvents().then((list) => setSharedName(list.find((e) => e.eventId === id)?.name ?? ''));
  }, [id]);
  const eventName = event?.name || sharedName;

  const create = async () => {
    setCreating(true);
    try {
      // The event must be on the server before anyone can join it.
      await requestSync().catch(() => undefined);
      const res = await createOrReuseInvitation(id, { expiresInHours: hours, maxUses: singleUse ? 1 : null, forceNew });
      haptics.success();
      setInvite({ token: res.token, expiresAt: res.expiresAt, reused: res.reused });
      if (res.reused) toast.show('Showing your open invitation for this event');
    } catch (e) {
      haptics.error();
      toast.error(e instanceof Error ? e.message : "Couldn't create the invitation.");
    } finally {
      setCreating(false);
    }
  };

  const link = invite ? inviteLink(invite.token) : '';
  const message = invite ? inviteShareMessage(eventName || 'an event', invite.token, invite.expiresAt) : '';
  const qrSize = Math.min(280, width - 96);
  const webInvites = cardSiteBase() !== null;

  const shareWhatsApp = async () => {
    const text = encodeURIComponent(message);
    try {
      await Linking.openURL(`whatsapp://send?text=${text}`);
    } catch {
      await Linking.openURL(`https://wa.me/?text=${text}`).catch(() => toast.error("Couldn't open WhatsApp."));
    }
  };
  const shareEmail = async () => {
    const subject = encodeURIComponent(`Invitation: ${eventName || 'event'} on Event Card Scanner`);
    await Linking.openURL(`mailto:?subject=${subject}&body=${encodeURIComponent(message)}`).catch(() =>
      toast.error('No email app found.'),
    );
  };

  return (
    <Screen header={<ScreenHeader variant="inline" back="close" title="Invite members" />}>
      <View style={styles.body}>
        <Text variant="subhead" color="textSecondary">
          {webInvites
            ? 'Anyone can scan this code with their phone camera. People who already have Event Card Scanner see '
            : 'People who already use Event Card Scanner can scan this code (Events → Join event) to see '}
          {eventName ? `“${eventName}”` : 'the event'}
          {webInvites
            ? ' in the app and choose whether to join. People without the app see an invitation page with a Download button; after installing and signing in with Google they are added automatically.'
            : ' and choose whether to join. Nobody is added until they accept.'}
        </Text>

        {invite ? (
          <>
            <Card style={styles.qrCard}>
              <View style={[styles.qrFrame, { borderRadius: theme.radii.lg }]}>
                <QRCode value={link} size={qrSize} accessibilityLabel="Invitation QR code" />
              </View>
              <Text variant="footnote" color="textSecondary" align="center">
                {singleUse ? 'Single use · ' : ''}
                {invite.reused ? 'Your open invitation · ' : ''}Valid until {formatDateTime(invite.expiresAt)}
              </Text>
            </Card>
            <View style={styles.row}>
              <Button
                label="WhatsApp"
                icon={MessageCircle}
                variant="accent"
                style={styles.flex}
                onPress={() => void shareWhatsApp()}
                testID="invite-whatsapp"
              />
              <Button label="Email" icon={Mail} variant="secondary" style={styles.flex} onPress={() => void shareEmail()} />
            </View>
            <View style={styles.row}>
              <Button
                label="More…"
                icon={Share2}
                variant="secondary"
                style={styles.flex}
                onPress={() => void Share.share({ message })}
              />
              <Button
                label="Copy link"
                icon={Copy}
                variant="secondary"
                style={styles.flex}
                onPress={async () => {
                  await Clipboard.setStringAsync(link);
                  toast.success('Invitation link copied');
                }}
              />
            </View>
            <Card style={[styles.note, { backgroundColor: theme.colors.surfaceMuted }]}>
              <ShieldCheck size={16} color={theme.colors.accent} />
              <Text variant="footnote" color="textSecondary" style={styles.flex}>
                {singleUse ? 'The first person to accept this invitation uses it up.' : 'Anyone with this link can join until it expires.'} Nobody joins without accepting. You can revoke it under
                Invitations; only the event owner can remove members.
              </Text>
            </Card>
            <Button
              label="Create a new invitation"
              variant="ghost"
              onPress={() => {
                setForceNew(true);
                setInvite(null);
              }}
            />
          </>
        ) : (
          <>
            <View>
              <Text variant="footnote" weight="semibold" style={styles.label}>
                Expires after
              </Text>
              <View style={styles.chips}>
                {EXPIRY.map((e) => (
                  <Chip key={e.hours} label={e.label} selected={hours === e.hours} onPress={() => setHours(e.hours)} />
                ))}
              </View>
            </View>
            <View>
              <Text variant="footnote" weight="semibold" style={styles.label}>
                Who can use it
              </Text>
              <View style={styles.chips}>
                <Chip label="Anyone with the code" selected={!singleUse} onPress={() => setSingleUse(false)} />
                <Chip label="One person" selected={singleUse} onPress={() => setSingleUse(true)} />
              </View>
            </View>
            <Button
              label="Generate invitation QR"
              icon={QrCode}
              variant="accent"
              size="lg"
              fullWidth
              loading={creating}
              onPress={() => void create()}
              testID="generate-invite"
            />
            <Text variant="caption" color="textTertiary">
              Needs an internet connection. Members can see the event details, the member list, and the cards shared with
              this event — never your other contacts or your private notes.
            </Text>
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: 16, paddingTop: 4 },
  qrCard: { alignItems: 'center', gap: 12 },
  qrFrame: { padding: 12, backgroundColor: '#FFFFFF' },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  label: { marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
