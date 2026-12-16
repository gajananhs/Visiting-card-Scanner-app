import { router, useLocalSearchParams } from 'expo-router';
import {
  Activity as ActivityIcon,
  CalendarDays,
  ListChecks,
  Clock,
  CloudOff,
  LogOut,
  MapPin,
  MoreHorizontal,
  QrCode,
  ScanLine,
  ShieldOff,
  User,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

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
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { formatEventDates, formatEventTimes } from '@/features/events/format';
import { invitationState, leaveEvent, removeMember, revokeInvitation } from '@/features/events/shared/api';
import { ActivityItem } from '@/features/events/shared/components/ActivityItem';
import { FollowUpsTab } from '@/features/events/shared/components/FollowUpsTab';
import { useSharedEventData } from '@/features/events/shared/hooks';
import type { SharedContactItem } from '@/features/events/shared/merge';
import { SharedCardThumb } from '@/features/events/shared/SharedCardThumb';
import type { EventMember } from '@/features/events/shared/types';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { followUpTotals } from '@/features/followups/stats';
import type { CurrentFollowUp } from '@/features/followups/types';
import { formatDateTime, relativeTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { pluralize } from '@/lib/strings';
import { useAuthStore } from '@/stores/authStore';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useScanStore } from '@/stores/scanStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

type Tab = 'overview' | 'followups' | 'contacts' | 'members' | 'activity' | 'invitations';

/**
 * Collaborative event dashboard, for the owner and for members. Shared data is
 * read live from the server (kept current by Realtime) and merged with cards
 * this phone shared that are not uploaded yet.
 */
export default function SharedEventScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const id = String(params.id);
  const [tab, setTab] = useState<Tab>(params.tab ?? 'overview');
  const myId = useAuthStore((s) => s.user?.id ?? null);
  const data = useSharedEventData(id);
  const { summary, access } = data;
  const isOwner = summary?.role === 'owner';
  const totals = followUpTotals(data.contacts.map((c) => data.statusOf(c.contact.id)));

  // Every member can invite; the owner also sees and manages everyone's invitations.
  const tabs: { value: Tab; label: string }[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'followups', label: 'Follow-ups' },
    { value: 'contacts', label: `Shared contacts${summary ? ` ${data.contacts.length}` : ''}` },
    { value: 'members', label: `Members${summary ? ` ${summary.memberCount}` : ''}` },
    { value: 'activity', label: 'Activity' },
    { value: 'invitations', label: isOwner ? 'Invitations' : 'My invitations' },
  ];

  const scan = () => {
    if (!summary) return;
    useScanStore.getState().start({
      // The owner's own event also gets the card in its private lead list.
      eventId: isOwner ? id : null,
      batch: true,
      sharedEvent: { id, name: summary.name },
    });
    router.push('/scan/camera');
  };
  const invite = () => router.push({ pathname: '/events/invite/[id]', params: { id } });

  const menu = async () => {
    const choice = await actionSheet({
      options: isOwner
        ? [
            { label: 'Edit event details', value: 'edit' },
            { label: 'Open my event page', value: 'own', description: 'Lead list, export, event mode' },
          ]
        : [{ label: 'Leave event', value: 'leave', destructive: true, description: 'You lose access to the shared contacts' }],
    });
    if (choice === 'edit') router.push({ pathname: '/events/edit', params: { id } });
    if (choice === 'own') router.push({ pathname: '/events/[id]', params: { id } });
    if (choice === 'leave') {
      const ok = await confirm({
        title: 'Leave this event?',
        message:
          "You'll stop seeing its shared contacts and members. Cards you shared stay with the event; your own copies stay in your contacts.",
        confirmLabel: 'Leave',
        destructive: true,
      });
      if (!ok) return;
      try {
        await leaveEvent(id);
        toast.show('You left the event');
        goBack('/events');
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't leave the event.");
      }
    }
  };

  const header = (
    <ScreenHeader
      variant="inline"
      title={summary?.name ?? 'Event'}
      right={
        summary ? <IconButton icon={MoreHorizontal} accessibilityLabel="Event options" onPress={() => void menu()} /> : undefined
      }
    />
  );

  if (access === 'no-access') {
    return (
      <Screen header={<ScreenHeader variant="inline" title="Event" />}>
        <EmptyState
          icon={ShieldOff}
          title="You no longer have access"
          message="You're not a member of this event, or it was deleted. Shared contacts are no longer available to you. Cards you scanned stay in your own contacts."
          actionLabel="Back to events"
          onAction={() => goBack('/events')}
        />
      </Screen>
    );
  }

  if (!summary) {
    return (
      <Screen header={header}>
        <View style={styles.gap}>
          <Skeleton height={28} width={220} />
          <Skeleton height={110} radius={16} />
          <Skeleton height={54} radius={14} />
        </View>
      </Screen>
    );
  }

  const dates = formatEventDates(summary.startsOn, summary.endsOn);
  const times = formatEventTimes(summary.startTime, summary.endTime);
  const place = [summary.location, summary.city].filter(Boolean).join(', ');

  return (
    <Screen
      header={header}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => void data.refresh()} />}
    >
      <View style={styles.root}>
        {access === 'offline' ? (
          <View style={[styles.banner, { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.md }]}>
            <CloudOff size={16} color={theme.colors.warning} />
            <Text variant="footnote" style={styles.flex}>
              You&apos;re offline. Cards you scan are saved on this phone and shared when you&apos;re back online. Only cards you
              shared from this phone are shown.
            </Text>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {tabs.map((t) => (
            <Chip key={t.value} label={t.label} selected={tab === t.value} onPress={() => setTab(t.value)} size="sm" />
          ))}
        </ScrollView>

        {tab === 'overview' ? (
          <View style={styles.root}>
            <View style={styles.gapSm}>
              <View style={styles.titleRow}>
                <Text variant="title2" accessibilityRole="header" style={styles.flex}>
                  {summary.name}
                </Text>
                <Badge label={isOwner ? 'Owner' : 'Member'} tone={isOwner ? 'accent' : 'info'} />
              </View>
              {dates ? <Meta icon={CalendarDays} text={dates} /> : null}
              {times ? <Meta icon={Clock} text={times} /> : null}
              {place ? <Meta icon={MapPin} text={place} /> : null}
              <Meta icon={User} text={`Organized by ${isOwner ? 'you' : summary.ownerName || summary.organizer || 'the owner'}`} />
              {summary.description ? (
                <Text variant="subhead" color="textSecondary">
                  {summary.description}
                </Text>
              ) : null}
            </View>

            <View style={styles.stats}>
              <Stat label="Members" value={summary.memberCount} onPress={() => setTab('members')} />
              <Stat label="Shared contacts" value={data.contacts.length} onPress={() => setTab('contacts')} />
              <Stat label="Followed up" value={totals.followedUp} onPress={() => setTab('followups')} />
            </View>
            {totals.overdue ? (
              <Button
                label={`${totals.overdue} overdue follow-up${totals.overdue === 1 ? '' : 's'}`}
                icon={ListChecks}
                variant="dangerSoft"
                fullWidth
                onPress={() => setTab('followups')}
              />
            ) : null}

            <Button label="Scan Business Card" icon={ScanLine} variant="accent" size="lg" fullWidth onPress={scan} testID="shared-scan" />
            <Button label="Invite Members" icon={UserPlus} variant="secondary" fullWidth onPress={invite} testID="invite-members" />

            <View>
              <GroupLabel title="Recent activity" />
              {data.activity.length ? (
                <ListGroup>
                  {data.activity.slice(0, 5).map((a) => (
                    <ActivityItem key={a.id} activity={a} myId={myId} />
                  ))}
                </ListGroup>
              ) : (
                <Text variant="footnote" color="textTertiary">
                  Nothing yet. Scan a card to share it with the team.
                </Text>
              )}
            </View>
          </View>
        ) : null}

        {tab === 'followups' ? (
          <FollowUpsTab
            overview={data.followUps}
            contacts={data.contacts}
            statusOf={data.statusOf}
            eventId={id}
            myId={myId}
            offline={access === 'offline'}
          />
        ) : null}

        {tab === 'contacts' ? (
          <ContactsTab items={data.contacts} names={data.names} eventId={id} onScan={scan} statusOf={data.statusOf} />
        ) : null}

        {tab === 'members' ? (
          <MembersTab
            members={data.members}
            names={data.names}
            isOwner={isOwner}
            myId={myId}
            onInvite={invite}
            onRemove={async (m) => {
              const ok = await confirm({
                title: `Remove ${m.displayName}?`,
                message: 'They lose access to this event and its shared contacts immediately. Cards they shared stay with the event.',
                confirmLabel: 'Remove',
                destructive: true,
              });
              if (!ok) return;
              try {
                await removeMember(id, m.userId);
                haptics.success();
                toast.show(`${m.displayName} was removed`);
                void data.refresh();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Couldn't remove the member.");
              }
            }}
          />
        ) : null}

        {tab === 'activity' ? (
          data.activity.length ? (
            <ListGroup>
              {data.activity.map((a) => (
                <ActivityItem
                  key={a.id}
                  activity={a}
                  myId={myId}
                  absoluteTime
                  onPress={
                    a.sharedContactId && a.kind !== 'contact_removed'
                      ? () => router.push({ pathname: '/events/shared/contact/[id]', params: { id: a.sharedContactId!, eventId: id } })
                      : undefined
                  }
                />
              ))}
            </ListGroup>
          ) : (
            <EmptyState
              compact
              icon={ActivityIcon}
              title="No activity yet"
              message="Joins, scanned cards, follow-ups and changes appear here."
            />
          )
        ) : null}

        {tab === 'invitations' ? (
          <View style={styles.gap}>
            <Button label="New invitation" icon={QrCode} variant="accent" fullWidth onPress={invite} />
            <Text variant="caption" color="textTertiary">
              {isOwner
                ? 'Invitations from every member. Revoke any of them; people who already joined stay members.'
                : 'Invitations you created. People you invite still have to accept before they join.'}
            </Text>
            {data.invitations.length ? (
              <ListGroup>
                {data.invitations.map((inv) => {
                  const state = invitationState(inv);
                  const label = { active: 'Active', revoked: 'Revoked', expired: 'Expired', used: 'Used' }[state];
                  const byMe = inv.createdBy === myId;
                  const by = byMe ? '' : ` by ${data.names.get(inv.createdBy ?? '') || 'a member'}`;
                  return (
                    <ListRow
                      key={inv.id}
                      title={`Created ${formatDateTime(inv.createdAt)}${by}`}
                      subtitle={`${pluralize(inv.useCount, 'join')}${inv.maxUses ? ` of ${inv.maxUses}` : ''} · ${
                        state === 'active' ? `expires ${formatDateTime(inv.expiresAt)}` : label.toLowerCase()
                      }`}
                      icon={QrCode}
                      trailing={
                        state === 'active' && (isOwner || byMe) ? (
                          <Button
                            label="Revoke"
                            size="sm"
                            variant="dangerSoft"
                            onPress={async () => {
                              const ok = await confirm({
                                title: 'Revoke this invitation?',
                                message: 'Its QR code and link stop working. People who already joined stay members.',
                                confirmLabel: 'Revoke',
                                destructive: true,
                              });
                              if (!ok) return;
                              try {
                                await revokeInvitation(inv.id);
                                toast.show('Invitation revoked');
                                void data.refresh();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "Couldn't revoke the invitation.");
                              }
                            }}
                          />
                        ) : (
                          <Badge label={label} />
                        )
                      }
                    />
                  );
                })}
              </ListGroup>
            ) : (
              <Text variant="footnote" color="textTertiary">
                No invitations yet.
              </Text>
            )}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

function ContactsTab({
  items,
  names,
  eventId,
  onScan,
  statusOf,
}: {
  items: SharedContactItem[];
  names: Map<string, string>;
  eventId: string;
  onScan: () => void;
  statusOf: (id: string) => CurrentFollowUp;
}) {
  if (!items.length) {
    return (
      <EmptyState
        compact
        icon={Users}
        title="No shared contacts yet"
        message="Cards any member scans for this event appear here for everyone."
        actionLabel="Scan Business Card"
        onAction={onScan}
      />
    );
  }
  return (
    <ListGroup>
      {items.map(({ contact: c, pending, mine }) => (
        <ListRow
          key={c.id}
          title={c.fullName || c.company || 'Unnamed contact'}
          subtitle={[
            [c.jobTitle, c.company].filter(Boolean).join(' · '),
            `Scanned by ${mine ? 'you' : (c.userId && names.get(c.userId)) || 'a member'} · ${relativeTime(c.scannedAt)}${
              pending ? ' · waiting to upload' : ''
            }`,
          ]
            .filter(Boolean)
            .join('\n')}
          numberOfLines={3}
          leading={<SharedCardThumb contact={c} size={48} />}
          trailing={
            pending ? (
              <Badge label="Uploading" tone="warning" />
            ) : (
              <FollowUpBadge status={statusOf(c.id).status} nextFollowUpAt={statusOf(c.id).nextFollowUpAt} />
            )
          }
          chevron
          onPress={() => router.push({ pathname: '/events/shared/contact/[id]', params: { id: c.id, eventId } })}
        />
      ))}
    </ListGroup>
  );
}

function MembersTab({
  members,
  names,
  isOwner,
  myId,
  onInvite,
  onRemove,
}: {
  members: EventMember[];
  names: Map<string, string>;
  isOwner: boolean;
  myId: string | null;
  onInvite: () => void;
  onRemove: (m: EventMember) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.gap}>
      <Button label="Invite Members" icon={UserPlus} variant="secondary" fullWidth onPress={onInvite} />
      <ListGroup>
        {members.map((m) => (
          <ListRow
            key={m.userId}
            title={`${m.displayName}${m.userId === myId ? ' (you)' : ''}`}
            subtitle={[
              m.role === 'owner' ? 'Owner' : 'Member',
              `joined ${relativeTime(m.joinedAt)}`,
              m.role !== 'owner' && m.invitedBy
                ? `invited by ${m.invitedBy === myId ? 'you' : names.get(m.invitedBy) || 'a former member'}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            numberOfLines={2}
            leading={<Avatar name={m.displayName} size={36} />}
            trailing={
              isOwner && m.role !== 'owner' ? (
                <IconButton icon={UserMinus} accessibilityLabel={`Remove ${m.displayName}`} onPress={() => onRemove(m)} />
              ) : m.role === 'owner' ? (
                <Badge label="Owner" tone="accent" />
              ) : undefined
            }
          />
        ))}
      </ListGroup>
      {!isOwner ? (
        <View style={styles.leaveHint}>
          <LogOut size={14} color={theme.colors.textTertiary} />
          <Text variant="caption" color="textTertiary">
            To leave this event, use the ••• menu.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Stat({ label, value, onPress }: { label: string; value: number; onPress: () => void }) {
  return (
    <Card style={styles.stat} onPress={onPress} accessibilityLabel={`${value} ${label}`}>
      <Text variant="title1">{value}</Text>
      <Text variant="footnote" color="textSecondary">
        {label}
      </Text>
    </Card>
  );
}

function Meta({ icon: Icon, text }: { icon: typeof MapPin; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.meta}>
      <Icon size={14} color={theme.colors.textSecondary} />
      <Text variant="footnote" color="textSecondary" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18 },
  gap: { gap: 12 },
  gapSm: { gap: 6 },
  flex: { flex: 1 },
  tabs: { gap: 8, paddingRight: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, gap: 2 },
  banner: { flexDirection: 'row', gap: 10, padding: 12, alignItems: 'flex-start' },
  leaveHint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
});
