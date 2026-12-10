import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  BarChart3,
  Bell,
  BellRing,
  CalendarDays,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  FolderOpen,
  Info,
  LifeBuoy,
  LogOut,
  MessageSquareText,
  Palette,
  ScanText,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react-native';
import { Linking, StyleSheet, View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  GroupLabel,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  Text,
} from '@/components/ui';
import { wipeLocalData } from '@/features/account';
import { requestSync } from '@/features/sync/syncService';
import { useDisplayName } from '@/hooks/useDisplayName';
import { relativeTime } from '@/lib/dates';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSyncStore } from '@/stores/syncStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '';

export default function ProfileScreen() {
  const theme = useTheme();
  const name = useDisplayName();
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const signOut = useAuthStore((s) => s.signOut);
  const sync = useSyncStore();

  const onSignOut = async () => {
    const choice = await actionSheet({
      title: 'Sign out',
      options: [
        {
          value: 'keep',
          label: 'Sign out, keep data on this phone',
          description: 'For your own phone. Changes sync when you sign in again.',
        },
        {
          value: 'remove',
          label: 'Sign out and remove data from this phone',
          description: 'For a shared or old phone. Everything stays in your account.',
          destructive: true,
        },
      ],
    });
    if (choice === 'keep') {
      await signOut();
      toast.info('Signed out');
      return;
    }
    if (choice !== 'remove') return;

    // Upload what we can first, so removing local data loses nothing that could be saved.
    await requestSync();
    const unsynced = useSyncStore.getState().pending;
    if (unsynced > 0) {
      const ok = await confirm({
        title: `${unsynced} change${unsynced === 1 ? '' : 's'} not backed up`,
        message: "These changes couldn't be uploaded (you may be offline) and will be lost if you remove the data now.",
        confirmLabel: 'Remove anyway',
        cancelLabel: 'Keep data',
        destructive: true,
      });
      if (!ok) return;
    }
    await signOut();
    await wipeLocalData();
    useSettingsStore.getState().reset();
    toast.info('Signed out and removed data from this phone');
  };

  const syncSubtitle =
    sync.state === 'syncing'
      ? 'Syncing…'
      : sync.state === 'offline'
        ? `Offline${sync.pending ? ` · ${sync.pending} waiting` : ''}`
        : sync.state === 'error'
          ? (sync.lastError ?? 'Sync problem — retrying')
          : sync.lastSyncedAt
            ? `Backed up ${relativeTime(sync.lastSyncedAt)}`
            : 'Ready';

  return (
    <Screen tabBar header={<ScreenHeader title="Profile" />}>
      <Card padded style={styles.account}>
        <View style={styles.accountRow}>
          <Avatar name={name || 'You'} size={56} />
          <View style={styles.flex}>
            <Text variant="title3" numberOfLines={1}>
              {name || 'Add your name'}
            </Text>
            <Text variant="footnote" color="textSecondary" numberOfLines={1}>
              {user?.email ?? 'Local mode · data stays on this phone'}
            </Text>
          </View>
          <Button label="Edit" variant="secondary" size="sm" onPress={() => router.push('/settings/account')} />
        </View>
        {status === 'signedIn' ? (
          <View style={[styles.syncRow, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md }]}>
            <Cloud size={16} color={sync.state === 'error' ? theme.colors.danger : theme.colors.accent} />
            <Text variant="footnote" style={styles.flex} numberOfLines={2}>
              {syncSubtitle}
            </Text>
            <Button label="Details" variant="ghost" size="sm" onPress={() => router.push('/settings/sync')} />
          </View>
        ) : isSupabaseConfigured ? (
          <View style={[styles.syncRow, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radii.md }]}>
            <CloudOff size={16} color={theme.colors.accent} />
            <Text variant="footnote" style={styles.flex}>
              Sign in to back up contacts and share your card by link.
            </Text>
            <Button label="Sign in" variant="accent" size="sm" onPress={() => router.push('/auth/sign-in')} />
          </View>
        ) : null}
      </Card>

      <GroupLabel title="Your network" style={styles.group} />
      <ListGroup>
        <ListRow icon={BellRing} title="Follow-ups" chevron onPress={() => router.push('/reminders')} />
        <ListRow icon={CalendarDays} title="Events" chevron onPress={() => router.push('/events')} />
        <ListRow icon={BarChart3} title="Reports" subtitle="Pipeline, activity and events" chevron onPress={() => router.push('/reports')} />
        <ListRow icon={Tag} title="Tags" chevron onPress={() => router.push('/tags')} />
        <ListRow icon={FolderOpen} title="Documents" subtitle="Brochures, price lists, presentations" chevron onPress={() => router.push('/documents')} />
        <ListRow icon={MessageSquareText} title="Message templates" subtitle="WhatsApp and email" chevron onPress={() => router.push('/templates')} />
        <ListRow icon={FileSpreadsheet} title="Import & export" subtitle="Excel, CSV, vCard, phone contacts" chevron onPress={() => router.push('/data')} />
      </ListGroup>

      <GroupLabel title="Preferences" style={styles.group} />
      <ListGroup>
        <ListRow icon={ScanText} title="Scanner" subtitle="Language, country, card images" chevron onPress={() => router.push('/settings/scanner')} />
        <ListRow icon={Palette} title="Appearance" chevron onPress={() => router.push('/settings/appearance')} />
        <ListRow icon={Bell} title="Notifications" chevron onPress={() => router.push('/settings/notifications')} />
        <ListRow icon={ShieldCheck} title="Privacy & data" chevron onPress={() => router.push('/settings/privacy')} />
        <ListRow icon={Cloud} title="Sync" value={status === 'signedIn' ? undefined : 'Off'} chevron onPress={() => router.push('/settings/sync')} />
        <ListRow icon={Sparkles} title="Assistant" subtitle="Optional AI features" chevron onPress={() => router.push('/assistant')} />
      </ListGroup>

      <GroupLabel title="Help" style={styles.group} />
      <ListGroup>
        {SUPPORT_EMAIL ? (
          <ListRow
            icon={LifeBuoy}
            title="Contact support"
            chevron
            onPress={() =>
              void Linking.openURL(
                `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Tessera support')}&body=${encodeURIComponent(
                  `\n\nApp version ${Constants.expoConfig?.version ?? ''}`,
                )}`,
              )
            }
          />
        ) : null}
        <ListRow icon={Info} title="About Tessera" value={Constants.expoConfig?.version} chevron onPress={() => router.push('/settings/about')} />
      </ListGroup>

      {status === 'signedIn' ? (
        <ListGroup style={styles.group}>
          <ListRow icon={LogOut} title="Sign out" destructive onPress={() => void onSignOut()} />
        </ListGroup>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  account: { gap: 14, marginTop: 4 },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  syncRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 4, paddingVertical: 6 },
  group: { marginTop: 26 },
});
