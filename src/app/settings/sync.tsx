import { router } from 'expo-router';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button, Card, GroupLabel, ListGroup, ListRow, Screen, ScreenHeader, Text, ToggleRow } from '@/components/ui';
import { requestSync } from '@/features/sync/syncService';
import { formatDateTime } from '@/lib/dates';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSyncStore } from '@/stores/syncStore';
import { useTheme } from '@/theme';

const STATE_LABEL = {
  disabled: 'Off',
  idle: 'Up to date',
  syncing: 'Syncing…',
  offline: 'Offline — will sync when connected',
  error: 'Some changes are waiting to retry',
} as const;

export default function SyncSettings() {
  const theme = useTheme();
  const status = useAuthStore((s) => s.status);
  const sync = useSyncStore();
  const autoSync = useSettingsStore((s) => s.autoSync);
  const set = useSettingsStore((s) => s.set);
  const signedIn = status === 'signedIn';

  return (
    <Screen header={<ScreenHeader variant="inline" back="back" title="Sync & backup" />}>
      <Card padded style={styles.hero}>
        <View style={[styles.icon, { backgroundColor: signedIn ? theme.colors.accentSoft : theme.colors.surfaceMuted }]}>
          {signedIn ? <Cloud size={22} color={theme.colors.accent} /> : <CloudOff size={22} color={theme.colors.textSecondary} />}
        </View>
        <Text variant="title3">{signedIn ? STATE_LABEL[sync.state] : 'Cloud backup is off'}</Text>
        <Text variant="footnote" color="textSecondary" align="center">
          {signedIn
            ? 'Tessera works offline first. Changes are saved on this phone instantly and synced to your account in the background.'
            : isSupabaseConfigured
              ? 'Sign in to back up your contacts and use them on another phone. Everything keeps working offline either way.'
              : 'This build has no cloud project configured, so all data stays on this phone. See docs/SUPABASE_SETUP.md.'}
        </Text>
        {signedIn ? (
          <Button
            label={sync.state === 'syncing' ? 'Syncing…' : 'Sync now'}
            icon={RefreshCw}
            variant="secondary"
            onPress={() => void requestSync()}
            loading={sync.state === 'syncing'}
          />
        ) : isSupabaseConfigured ? (
          <Button label="Sign in" variant="accent" onPress={() => router.push('/auth/sign-in')} />
        ) : null}
      </Card>

      {signedIn ? (
        <>
          <GroupLabel title="Status" style={styles.group} />
          <ListGroup>
            <ListRow title="Last synced" value={sync.lastSyncedAt ? formatDateTime(sync.lastSyncedAt) : 'Not yet'} />
            <ListRow title="Changes waiting" value={String(sync.pending)} />
            <ListRow title="Connection" value={sync.online ? 'Online' : 'Offline'} />
            {sync.lastConflicts ? (
              <ListRow
                title="Conflicts resolved"
                subtitle="When the same contact changed on two devices, the most recent edit was kept."
                value={String(sync.lastConflicts)}
              />
            ) : null}
            {sync.lastError ? <ListRow title="Last problem" subtitle={sync.lastError} /> : null}
          </ListGroup>
          <GroupLabel title="Options" style={styles.group} />
          <ListGroup>
            <ToggleRow
              title="Sync automatically"
              subtitle="On app open, when you reconnect and after changes"
              value={autoSync}
              onValueChange={(v) => set('autoSync', v)}
            />
          </ListGroup>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  group: { marginTop: 26 },
});
