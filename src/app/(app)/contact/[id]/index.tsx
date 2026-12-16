import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, GitMerge, MoreHorizontal, Plus, Star, Tag as TagIcon, UserX, UsersRound } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import {
  Avatar,
  Card,
  Chip,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  Text,
  goBack,
} from '@/components/ui';
import { contactsRepo, eventsRepo, imagesRepo, notesRepo, remindersRepo, tagsRepo } from '@/db';
import { ActivityTimeline } from '@/features/contacts/components/ActivityTimeline';
import { CardImagesStrip } from '@/features/contacts/components/CardImagesStrip';
import { ContactDetails } from '@/features/contacts/components/ContactDetails';
import { FollowUpList } from '@/features/contacts/components/FollowUpList';
import { LeadBadge } from '@/features/contacts/components/LeadBadge';
import { NotesList } from '@/features/contacts/components/NotesList';
import { ProfileSection } from '@/features/contacts/components/ProfileSection';
import { QuickActions } from '@/features/contacts/components/QuickActions';
import { TagPickerSheet } from '@/features/contacts/components/TagPickerSheet';
import { useContact, useDuplicatesOf } from '@/features/contacts/hooks';
import { useContactActions } from '@/features/contacts/useContactActions';
import { ContactDocuments } from '@/features/documents/components/ContactDocuments';
import { shareContactToEvent } from '@/features/events/shared/shareContact';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { FollowUpPanel } from '@/features/followups/components/FollowUpPanel';
import { useContactFollowUps, useTeamStatuses } from '@/features/followups/hooks';
import { LeadPanel, LeadStatusBadge } from '@/features/leads/components/LeadPanel';
import { removeFollowUp } from '@/features/reminders/service';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { formatDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { ContactSource } from '@/types/models';

const SOURCE_LABELS: Record<ContactSource, string> = {
  scan: 'scanned card',
  manual: 'manual entry',
  import_csv: 'CSV import',
  import_device: 'phone contacts',
  qr: 'QR code',
  merge: 'merge',
};

export default function ContactProfileScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: contact, loading } = useContact(id);
  const actions = useContactActions(contact);
  const duplicates = useDuplicatesOf(contact);
  const [tagSheet, setTagSheet] = useState(false);
  const followUps = useContactFollowUps(id);
  const team = useTeamStatuses(id);

  const { data: images = [] } = useLiveQuery(() => imagesRepo.imagesForContact(id), [id], ['contact_card_images']);
  const { data: tags = [] } = useLiveQuery(() => tagsRepo.tagsForContact(id), [id], ['contact_tags', 'tags']);
  const { data: notes = [] } = useLiveQuery(() => notesRepo.notesForContact(id), [id], ['contact_notes']);
  const { data: reminders = [] } = useLiveQuery(
    () => remindersRepo.listReminders({ contactId: id }),
    [id],
    ['follow_up_reminders'],
  );
  const { data: events = [] } = useLiveQuery(
    () => eventsRepo.eventsForContact(id),
    [id],
    ['event_contacts', 'networking_events'],
  );
  const { data: activity = [] } = useLiveQuery(
    () => notesRepo.interactionsForContact(id),
    [id],
    ['contact_interactions'],
  );

  if (!contact) {
    return (
      <Screen header={<ScreenHeader back="back" />}>
        {!loading && contact === null ? (
          <EmptyState
            icon={UserX}
            title="Contact not found"
            message="It may have been deleted or merged into another contact."
            actionLabel="Back to contacts"
            onAction={() => goBack('/contacts')}
          />
        ) : null}
      </Screen>
    );
  }

  const name = displayName(contact);
  const subtitle = [contact.jobTitle, contact.department].filter(Boolean).join(', ');
  const hero = contact.avatarUri ?? images.find((i) => i.localUri && i.side === 'front')?.localUri ?? null;
  const pendingReminders = reminders.filter((r) => r.status === 'pending');
  const nextFollowUp = pendingReminders.reduce<(typeof pendingReminders)[number] | null>(
    (min, r) => (!min || r.dueAt < min.dueAt ? r : min),
    null,
  );
  const doneReminders = reminders.filter((r) => r.status === 'done').slice(0, 3);
  const metLine = [contact.metAt, contact.metOn ? formatDay(contact.metOn) : ''].filter(Boolean).join(' · ');
  const topDuplicate = duplicates[0];

  const addFollowUp = () => router.push({ pathname: '/reminders/edit', params: { contactId: id } });
  const recordFollowUp = () => router.push({ pathname: '/follow-up/new', params: { contactId: id } });

  const toggleFavorite = async () => {
    haptics.selection();
    await contactsRepo.setFavorite(id, !contact.isFavorite);
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${name}?`,
      message: 'Notes, voice notes, card images and follow-ups for this contact are deleted as well.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    for (const r of pendingReminders) await removeFollowUp(r.id);
    await contactsRepo.deleteContact(id);
    toast.show(`${name} deleted`);
    goBack('/contacts');
  };

  const openMenu = async () => {
    const choice = await actionSheet({
      title: name,
      options: [
        { label: 'Edit details', value: 'edit' },
        ...(actions.can.whatsapp
          ? [{ label: 'WhatsApp from a template', value: 'wa-template', description: 'Review, then send in WhatsApp' }]
          : []),
        ...(actions.can.email ? [{ label: 'Email from a template', value: 'email-template' }] : []),
        { label: 'Log a call, meeting or message', value: 'log' },
        { label: 'Share as vCard', value: 'share', description: 'Send to WhatsApp, email or any app' },
        { label: 'Share with an event team', value: 'event-share', description: 'Members of the event see this card' },
        { label: 'Save to phone contacts', value: 'phone' },
        { label: 'Add follow-up reminder', value: 'remind' },
        { label: 'Merge with another contact', value: 'merge' },
        { label: 'Delete contact', value: 'delete', destructive: true },
      ],
    });
    if (choice === 'edit') router.push({ pathname: '/contact/[id]/edit', params: { id } });
    if (choice === 'wa-template') router.push({ pathname: '/contact/[id]/message', params: { id, channel: 'whatsapp' } });
    if (choice === 'email-template') router.push({ pathname: '/contact/[id]/message', params: { id, channel: 'email' } });
    if (choice === 'log') router.push({ pathname: '/contact/[id]/activity', params: { id } });
    if (choice === 'share') await actions.share();
    if (choice === 'event-share') await shareContactToEvent(id);
    if (choice === 'phone') await actions.saveToPhone();
    if (choice === 'remind') addFollowUp();
    if (choice === 'merge') router.push({ pathname: '/contact/merge', params: { primary: id } });
    if (choice === 'delete') await remove();
  };

  return (
    <Screen
      header={
        <ScreenHeader
          back="back"
          onBack={() => goBack('/contacts')}
          right={
            <>
              <IconButton
                icon={Star}
                accessibilityLabel={contact.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
                onPress={toggleFavorite}
                variant="filled"
                size={38}
                iconColor={contact.isFavorite ? theme.colors.warning : undefined}
              />
              <IconButton icon={MoreHorizontal} accessibilityLabel="More actions" onPress={openMenu} variant="filled" size={38} />
            </>
          }
        />
      }
    >
      <Animated.View entering={FadeIn.duration(200)} style={styles.content}>
        <View style={styles.hero}>
          <Avatar name={name} uri={hero} size={92} square={!contact.avatarUri && !!hero} />
          <View style={styles.heroText}>
            <Text variant="title1" align="center" selectable>
              {name}
            </Text>
            {subtitle ? (
              <Text variant="callout" color="textSecondary" align="center">
                {subtitle}
              </Text>
            ) : null}
            {contact.company && contact.fullName ? (
              <Text variant="callout" weight="medium" align="center">
                {contact.company}
              </Text>
            ) : null}
            {metLine ? (
              <Text variant="footnote" color="textTertiary" align="center">
                Met at {metLine}
              </Text>
            ) : null}
          </View>
          <View style={styles.tagRow}>
            <LeadStatusBadge status={contact.leadStatus} />
            <FollowUpBadge status={followUps.current.status} nextFollowUpAt={followUps.current.nextFollowUpAt} hidePending />
            <LeadBadge rating={contact.leadRating} />
            {tags.map((t) => (
              <Chip key={t.id} label={t.name} dotColor={t.color} size="sm" onPress={() => setTagSheet(true)} />
            ))}
            <Chip
              label={tags.length ? 'Edit tags' : 'Add tag'}
              icon={tags.length ? TagIcon : Plus}
              size="sm"
              onPress={() => setTagSheet(true)}
            />
          </View>
        </View>

        <QuickActions actions={actions} />

        {topDuplicate ? (
          <Pressable
            onPress={() =>
              router.push({ pathname: '/contact/merge', params: { primary: id, secondary: topDuplicate.contact.id } })
            }
            accessibilityRole="button"
            accessibilityLabel={`Possible duplicate: ${displayName(topDuplicate.contact)}. Review and merge`}
            style={({ pressed }) => [
              styles.dupBanner,
              { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.lg, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <GitMerge size={18} color={theme.colors.warning} />
            <View style={styles.flex}>
              <Text variant="subhead" weight="semibold">
                Possible duplicate
              </Text>
              <Text variant="footnote" color="textSecondary" numberOfLines={1}>
                {displayName(topDuplicate.contact)}
                {topDuplicate.contact.company ? ` · ${topDuplicate.contact.company}` : ''} — tap to review
              </Text>
            </View>
          </Pressable>
        ) : null}

        <CardImagesStrip images={images} />

        <ContactDetails contact={contact} actions={actions} />

        <ProfileSection title="Lead">
          <LeadPanel
            contact={contact}
            nextFollowUp={nextFollowUp}
            onAddFollowUp={addFollowUp}
            onOpenFollowUp={(rid) => router.push({ pathname: '/reminders/edit', params: { id: rid } })}
          />
        </ProfileSection>

        <ProfileSection title="Follow-up">
          <FollowUpPanel
            current={followUps.current}
            records={followUps.records}
            loading={followUps.loading}
            onRecord={recordFollowUp}
            scopeNote="Private: only you can see this history."
          />
          {team.items.length ? (
            <View style={styles.teamBlock}>
              <Text variant="overline" color="textTertiary">
                In team events
              </Text>
              <ListGroup>
                {team.items.map((t) => (
                  <ListRow
                    key={t.sharedContactId}
                    icon={UsersRound}
                    iconTint={theme.colors.info}
                    iconBackground={theme.colors.infoSoft}
                    title={t.eventName}
                    subtitle={
                      t.current.lastFollowUpAt
                        ? `Last by ${t.current.lastActorName || 'a member'} · ${formatDay(t.current.lastFollowUpAt)}`
                        : team.offline
                          ? 'Connect to see the team status'
                          : 'No team follow-up yet'
                    }
                    trailing={<FollowUpBadge status={t.current.status} nextFollowUpAt={t.current.nextFollowUpAt} />}
                    chevron
                    onPress={() =>
                      router.push({ pathname: '/events/shared/contact/[id]', params: { id: t.sharedContactId, eventId: t.eventId } })
                    }
                  />
                ))}
              </ListGroup>
              <Text variant="caption" color="textTertiary">
                Each event keeps its own follow-up history, visible to its members. It is not mixed with your private history.
              </Text>
            </View>
          ) : null}
        </ProfileSection>

        <ProfileSection title="Reminders" actions={[{ label: 'Add', onPress: addFollowUp }]}>
          {pendingReminders.length || doneReminders.length ? (
            <FollowUpList reminders={[...pendingReminders, ...doneReminders]} />
          ) : (
            <Card onPress={addFollowUp} accessibilityLabel="Add a follow-up reminder">
              <Text variant="subhead" color="textSecondary">
                No reminders. Set one so this lead doesn&apos;t go cold.
              </Text>
            </Card>
          )}
        </ProfileSection>

        <ProfileSection
          title="Notes"
          actions={[
            { label: 'Voice', onPress: () => router.push({ pathname: '/contact/[id]/note', params: { id, kind: 'voice' } }) },
            { label: 'Write', onPress: () => router.push({ pathname: '/contact/[id]/note', params: { id } }) },
          ]}
        >
          {contact.notes ? (
            <Card style={styles.noteCard}>
              <Text variant="caption" color="textTertiary">
                From the contact card
              </Text>
              <Text variant="callout" selectable>
                {contact.notes}
              </Text>
            </Card>
          ) : null}
          {notes.length ? (
            <NotesList notes={notes} />
          ) : !contact.notes ? (
            <Text variant="subhead" color="textTertiary">
              Capture what you talked about while it&apos;s fresh — type it or record a voice note.
            </Text>
          ) : null}
        </ProfileSection>

        <ContactDocuments contact={contact} />

        {events.length ? (
          <ProfileSection title="Events">
            <ListGroup>
              {events.map((e) => (
                <ListRow
                  key={e.id}
                  icon={CalendarDays}
                  title={e.name}
                  subtitle={[e.location, formatDay(e.startsOn)].filter(Boolean).join(' · ') || undefined}
                  chevron
                  onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
                />
              ))}
            </ListGroup>
          </ProfileSection>
        ) : null}

        <ProfileSection
          title="Activity"
          actions={[{ label: 'Log', onPress: () => router.push({ pathname: '/contact/[id]/activity', params: { id } }) }]}
        >
          {activity.length ? (
            <ActivityTimeline items={activity} />
          ) : (
            <Text variant="subhead" color="textTertiary">
              Log calls, meetings and messages to keep a history with this contact.
            </Text>
          )}
        </ProfileSection>

        <Text variant="caption" color="textTertiary" align="center" style={styles.meta}>
          Added {formatDay(contact.createdAt)} from {SOURCE_LABELS[contact.source]}
          {contact.updatedAt !== contact.createdAt ? ` · Updated ${formatDay(contact.updatedAt)}` : ''}
        </Text>
      </Animated.View>

      <TagPickerSheet
        visible={tagSheet}
        onClose={() => setTagSheet(false)}
        selectedIds={tags.map((t) => t.id)}
        onDone={(ids) => tagsRepo.setContactTags(id, ids)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: 28, paddingTop: 4 },
  hero: { alignItems: 'center', gap: 14 },
  heroText: { alignItems: 'center', gap: 3, paddingHorizontal: 12 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dupBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  noteCard: { gap: 6, marginBottom: 2 },
  teamBlock: { gap: 8 },
  meta: { marginTop: -8 },
});
