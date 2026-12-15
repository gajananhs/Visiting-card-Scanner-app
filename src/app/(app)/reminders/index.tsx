import { router, useFocusEffect } from 'expo-router';
import { BellOff, BellRing, Plus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import {
  Button,
  EmptyState,
  GroupLabel,
  IconButton,
  ListGroup,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components/ui';
import { remindersRepo } from '@/db';
import type { ReminderWithContact } from '@/db/repositories/reminders';
import { completeWithUndo, showReminderActions } from '@/features/reminders/actions';
import { ReminderRow } from '@/features/reminders/components/ReminderRow';
import { DUE_GROUP_TITLES, groupByDue } from '@/features/reminders/grouping';
import { getNotificationPermission, type PermissionState } from '@/features/reminders/notifications';
import { reopenFollowUp } from '@/features/reminders/service';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme';

type Tab = 'pending' | 'done';

export default function RemindersScreen() {
  const theme = useTheme();
  const [tab, setTab] = useState<Tab>('pending');
  const [permission, setPermission] = useState<PermissionState>('granted');
  const remindersEnabled = useSettingsStore((s) => s.remindersEnabled);

  useFocusEffect(
    useCallback(() => {
      void getNotificationPermission().then(setPermission).catch(() => {});
    }, []),
  );

  const { data, loading } = useLiveQuery(
    () => remindersRepo.listReminders({ status: tab, limit: tab === 'done' ? 200 : undefined }),
    [tab],
    ['follow_up_reminders', 'contacts'],
  );

  const open = (r: ReminderWithContact) => {
    if (r.contactId) router.push({ pathname: '/contact/[id]', params: { id: r.contactId } });
    else router.push({ pathname: '/reminders/edit', params: { id: r.id } });
  };
  const toggle = (r: ReminderWithContact) => (r.status === 'done' ? void reopenFollowUp(r.id) : void completeWithUndo(r));

  const renderRows = (items: ReminderWithContact[]) => (
    <ListGroup>
      {items.map((r) => (
        <ReminderRow
          key={r.id}
          reminder={r}
          onPress={() => open(r)}
          onLongPress={() => void showReminderActions(r)}
          onToggle={() => toggle(r)}
        />
      ))}
    </ListGroup>
  );

  const list = data ?? [];

  return (
    <Screen
      header={
        <ScreenHeader
          title="Follow-ups"
          right={
            <IconButton
              icon={Plus}
              variant="accent"
              size={38}
              accessibilityLabel="New follow-up"
              onPress={() => router.push('/reminders/edit')}
            />
          }
        />
      }
    >
      <SegmentedControl
        options={[
          { label: 'Pending', value: 'pending' },
          { label: 'Done', value: 'done' },
        ]}
        value={tab}
        onChange={setTab}
        style={styles.segment}
      />

      {tab === 'pending' && (permission === 'denied' || !remindersEnabled) ? (
        <View
          style={[styles.banner, { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.lg }]}
          accessibilityRole="alert"
        >
          <BellOff size={20} color={theme.colors.warning} />
          <View style={styles.bannerBody}>
            <Text variant="subhead" weight="semibold">
              {remindersEnabled ? 'Notifications are blocked' : 'Reminder alerts are off'}
            </Text>
            <Text variant="footnote" color="textSecondary">
              {remindersEnabled
                ? 'Follow-ups are saved, but you will not be alerted. Allow notifications for Event Card Scanner in Settings.'
                : 'Turn on reminder alerts in Settings → Notifications to be notified when follow-ups are due.'}
            </Text>
            <Button
              label={remindersEnabled ? 'Open settings' : 'Notification settings'}
              size="sm"
              variant="secondary"
              onPress={() => (remindersEnabled ? void Linking.openSettings() : router.push('/settings/notifications'))}
              style={styles.bannerButton}
            />
          </View>
        </View>
      ) : null}

      {loading && !data ? (
        <View style={styles.skeletons}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={64} radius={16} />
          ))}
        </View>
      ) : list.length === 0 ? (
        <EmptyState
          icon={BellRing}
          title={tab === 'pending' ? 'No follow-ups due' : 'Nothing completed yet'}
          message={
            tab === 'pending'
              ? 'Set a reminder when you scan a card or from any contact, and Event Card Scanner will nudge you at the right time.'
              : 'Completed follow-ups appear here.'
          }
          actionLabel={tab === 'pending' ? 'New follow-up' : undefined}
          onAction={tab === 'pending' ? () => router.push('/reminders/edit') : undefined}
        />
      ) : tab === 'pending' ? (
        <View style={styles.groups}>
          {groupByDue(list).map(({ group, items }) => (
            <View key={group}>
              <GroupLabel title={`${DUE_GROUP_TITLES[group]} · ${items.length}`} />
              {renderRows(items)}
            </View>
          ))}
          <Text variant="caption" color="textTertiary" align="center">
            Long press a follow-up to snooze, edit or delete it.
          </Text>
        </View>
      ) : (
        renderRows(list)
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  segment: { marginTop: 4, marginBottom: 16 },
  banner: { flexDirection: 'row', gap: 12, padding: 16, marginBottom: 16 },
  bannerBody: { flex: 1, gap: 4 },
  bannerButton: { alignSelf: 'flex-start', marginTop: 8 },
  skeletons: { gap: 10 },
  groups: { gap: 18 },
});
