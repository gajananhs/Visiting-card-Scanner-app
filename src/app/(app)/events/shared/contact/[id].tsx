import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Building2, Globe, Lock, Mail, MapPin, MoreHorizontal, Pencil, Phone, Trash2, UserPlus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  GroupLabel,
  IconButton,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
  TextField,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { contactsRepo, sharedContactsRepo } from '@/db';
import { emptyDraft } from '@/features/contacts/draft';
import { confirmOpenLink, linkHost } from '@/features/events/links';
import {
  cachedSharedEvents,
  getSharedContact,
  listMembers,
  removeSharedContact,
  SharedEventError,
} from '@/features/events/shared/api';
import { useSharedCardImage } from '@/features/events/shared/SharedCardThumb';
import type { SharedContact } from '@/features/events/shared/types';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { FollowUpPanel } from '@/features/followups/components/FollowUpPanel';
import { useSharedFollowUps } from '@/features/followups/hooks';
import { LEAD_STATUS_LABELS } from '@/features/leads/status';
import { formatDateTime, relativeTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/stores/authStore';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

/**
 * One business card shared with an event: its details, who scanned it and
 * when, and the viewer's own private notes (never visible to other members).
 */
export default function SharedContactScreen() {
  const theme = useTheme();
  const { id, eventId } = useLocalSearchParams<{ id: string; eventId: string }>();
  const myId = useAuthStore((s) => s.user?.id ?? null);
  const [contact, setContact] = useState<SharedContact | null>(null);
  const [mine, setMine] = useState(false);
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'no-access' | 'offline'>('loading');
  const [scannerName, setScannerName] = useState('');
  const [isOwner, setIsOwner] = useState(false);
  const [notes, setNotes] = useState<sharedContactsRepo.SharedNote[]>([]);
  const [draftNote, setDraftNote] = useState('');
  const followUps = useSharedFollowUps(eventId, id);

  const load = useCallback(async () => {
    const [own, pendingIds, events] = await Promise.all([
      sharedContactsRepo.getOwnShared(id),
      sharedContactsRepo.pendingSharedIds(),
      cachedSharedEvents(),
    ]);
    setIsOwner(events.find((e) => e.eventId === eventId)?.role === 'owner');
    setNotes(await sharedContactsRepo.listNotes(id));
    try {
      const remote = await getSharedContact(id);
      if (remote && !remote.deletedAt) {
        const local = own && !own.deletedAt ? own : null;
        const isPending = !!local && pendingIds.has(id);
        setContact(isPending ? { ...local!, cardImagePath: local!.cardImagePath ?? remote.cardImagePath } : { ...remote, cardImageLocalUri: local?.cardImageLocalUri ?? null });
        setMine(remote.userId === myId);
        setPending(isPending);
        setState('ok');
        const members = await listMembers(eventId).catch(() => []);
        setScannerName(members.find((m) => m.userId === remote.userId)?.displayName ?? '');
        return;
      }
      if (own && !own.deletedAt) {
        // Not on the server yet (offline scan waiting to upload).
        setContact(own);
        setMine(true);
        setPending(true);
        setState('ok');
        return;
      }
      setContact(null);
      setState(remote?.deletedAt || own?.deletedAt ? 'gone' : 'no-access');
    } catch (e) {
      if (own && !own.deletedAt) {
        setContact(own);
        setMine(true);
        setPending(pendingIds.has(id));
        setState('ok');
      } else {
        setContact(null);
        setState(e instanceof SharedEventError && e.offline ? 'offline' : 'no-access');
      }
    }
  }, [id, eventId, myId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const image = useSharedCardImage(contact ?? { cardImageLocalUri: null, cardImagePath: null });

  const addNote = async () => {
    try {
      await sharedContactsRepo.addNote(eventId, id, draftNote);
      setDraftNote('');
      setNotes(await sharedContactsRepo.listNotes(id));
      haptics.success();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the note.");
    }
  };

  const saveToMyContacts = async () => {
    if (!contact) return;
    const created = await contactsRepo.createContact(
      emptyDraft({
        fullName: contact.fullName,
        jobTitle: contact.jobTitle,
        department: contact.department,
        company: contact.company,
        phones: contact.phones,
        emails: contact.emails,
        websites: contact.websites,
        address: contact.address,
        source: 'manual',
      }),
    );
    toast.success('Saved to your contacts');
    router.push({ pathname: '/contact/[id]', params: { id: created.id } });
  };

  const remove = async () => {
    if (!contact) return;
    const ok = await confirm({
      title: 'Remove from this event?',
      message: mine
        ? 'Members will no longer see this card. Your own contact is kept.'
        : 'Members will no longer see this card. The person who shared it keeps their own copy.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    try {
      if (mine) await sharedContactsRepo.unshare(contact.id);
      else await removeSharedContact(contact.id);
      toast.show('Removed from the event');
      goBack(`/events/shared/${eventId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove the card.");
    }
  };

  const menu = async () => {
    const options = [
      ...(mine ? [{ label: 'Edit shared details', value: 'edit' }] : [{ label: 'Save to my contacts', value: 'save' }]),
      ...(mine || isOwner ? [{ label: 'Remove from event', value: 'remove', destructive: true }] : []),
    ];
    const choice = await actionSheet({ options });
    if (choice === 'edit') router.push({ pathname: '/events/shared/contact/edit', params: { id, eventId } });
    if (choice === 'save') await saveToMyContacts();
    if (choice === 'remove') await remove();
  };

  const header = (
    <ScreenHeader
      variant="inline"
      title={contact?.fullName || 'Shared contact'}
      right={contact ? <IconButton icon={MoreHorizontal} accessibilityLabel="Contact options" onPress={() => void menu()} /> : undefined}
    />
  );

  if (state === 'loading') {
    return (
      <Screen header={header}>
        <View style={styles.gap}>
          <Skeleton height={180} radius={16} />
          <Skeleton height={28} width={200} />
        </View>
      </Screen>
    );
  }
  if (!contact) {
    const msg =
      state === 'gone'
        ? { title: 'Removed from the event', message: 'This card is no longer shared with the event.' }
        : state === 'offline'
          ? { title: "You're offline", message: 'Connect to the internet to see cards other members shared.' }
          : { title: 'Not available', message: "You don't have access to this card any more." };
    return (
      <Screen header={<ScreenHeader variant="inline" title="Shared contact" />}>
        <EmptyState icon={Lock} title={msg.title} message={msg.message} actionLabel="Back" onAction={() => goBack('/events')} />
      </Screen>
    );
  }

  const c = contact;
  const address = [c.address.street, c.address.city, c.address.state, c.address.postalCode, c.address.country].filter(Boolean).join(', ');

  return (
    <Screen header={header} keyboard>
      <View style={styles.root}>
        {image ? (
          <View style={[styles.cardImage, { borderRadius: theme.radii.lg, backgroundColor: theme.colors.surfaceMuted }]}>
            <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel="Scanned business card" />
          </View>
        ) : null}

        <View style={styles.gapSm}>
          <Text variant="title2" accessibilityRole="header">
            {c.fullName || c.company || 'Unnamed contact'}
          </Text>
          {c.jobTitle || c.department ? (
            <Text variant="subhead" color="textSecondary">
              {[c.jobTitle, c.department].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          <View style={styles.badges}>
            <FollowUpBadge status={followUps.current.status} nextFollowUpAt={followUps.current.nextFollowUpAt} short={false} />
            <Badge label={`Lead: ${LEAD_STATUS_LABELS[c.leadStatus]}`} tone="neutral" />
            {pending ? <Badge label="Waiting to upload" tone="warning" /> : null}
          </View>
          <Text variant="footnote" color="textTertiary">
            Scanned by {mine ? 'you' : scannerName || 'a member'} · {formatDateTime(c.scannedAt)} ({relativeTime(c.scannedAt)})
          </Text>
        </View>

        <ListGroup>
          {c.company ? <ListRow title={c.company} subtitle="Company" icon={Building2} /> : null}
          {c.phones.map((p, i) => (
            <ListRow
              key={`p${i}`}
              title={p.value}
              subtitle="Phone"
              icon={Phone}
              onPress={() => void Linking.openURL(`tel:${(p.e164 ?? p.value).replace(/[^\d+]/g, '')}`).catch(() => toast.error("Couldn't start a call."))}
            />
          ))}
          {c.emails.map((e, i) => (
            <ListRow
              key={`e${i}`}
              title={e.value}
              subtitle="Email"
              icon={Mail}
              onPress={() => void Linking.openURL(`mailto:${e.value}`).catch(() => toast.error("Couldn't open email."))}
            />
          ))}
          {c.websites.map((w, i) => (
            <ListRow key={`w${i}`} title={linkHost(w.value)} subtitle="Website" icon={Globe} onPress={() => void confirmOpenLink(w.value)} />
          ))}
          {address ? <ListRow title={address} subtitle="Address" icon={MapPin} numberOfLines={3} /> : null}
        </ListGroup>

        <View style={styles.row}>
          {mine ? (
            <Button
              label="Edit shared details"
              icon={Pencil}
              variant="secondary"
              style={styles.flex}
              onPress={() => router.push({ pathname: '/events/shared/contact/edit', params: { id, eventId } })}
            />
          ) : (
            <Button label="Save to my contacts" icon={UserPlus} variant="secondary" style={styles.flex} onPress={() => void saveToMyContacts()} />
          )}
        </View>

        <View style={styles.gap}>
          <GroupLabel title="Team follow-up" />
          <FollowUpPanel
            current={followUps.current}
            records={followUps.records}
            loading={followUps.access === 'loading'}
            onRecord={() =>
              router.push({
                pathname: '/follow-up/new',
                params: { eventId, sharedContactId: id, name: c.fullName || c.company || '' },
              })
            }
            scopeNote={
              followUps.access === 'offline'
                ? "You're offline: showing what this phone knows. Follow-ups you record now upload later."
                : 'Shared with all event members, with your name on each record.'
            }
          />
        </View>

        <View style={styles.gap}>
          <GroupLabel title="My private notes" />
          <View style={[styles.privacy, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md }]}>
            <Lock size={14} color={theme.colors.textSecondary} />
            <Text variant="caption" color="textSecondary" style={styles.flex}>
              Only you can see these notes. Other members never see them.
            </Text>
          </View>
          <TextField
            value={draftNote}
            onChangeText={setDraftNote}
            placeholder="Add a private note…"
            multiline
            maxLength={4000}
            testID="private-note-input"
          />
          <Button label="Save note" size="sm" variant="secondary" disabled={!draftNote.trim()} onPress={() => void addNote()} />
          {notes.map((n) => (
            <Card key={n.id} style={styles.note}>
              <Text variant="subhead" style={styles.flex} selectable>
                {n.body}
              </Text>
              <View style={styles.noteFoot}>
                <Text variant="caption" color="textTertiary">
                  {relativeTime(n.createdAt)}
                </Text>
                <IconButton
                  icon={Trash2}
                  size={30}
                  accessibilityLabel="Delete note"
                  onPress={async () => {
                    await sharedContactsRepo.deleteNote(n.id);
                    setNotes(await sharedContactsRepo.listNotes(id));
                  }}
                />
              </View>
            </Card>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18 },
  gap: { gap: 10 },
  gapSm: { gap: 6 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  badges: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  cardImage: { width: '100%', aspectRatio: 1.6, overflow: 'hidden' },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  note: { gap: 6 },
  noteFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
