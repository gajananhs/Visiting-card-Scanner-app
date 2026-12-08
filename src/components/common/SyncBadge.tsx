import { router } from 'expo-router';
import { Cloud, CloudExclamationPoint, CloudOff, RefreshCw } from 'lucide-react-native';

import { IconButton } from '@/components/ui';
import { useSyncStore } from '@/stores/syncStore';
import { useTheme } from '@/theme';

/** Compact sync indicator for headers; opens the sync settings. */
export function SyncBadge() {
  const theme = useTheme();
  const state = useSyncStore((s) => s.state);
  const pending = useSyncStore((s) => s.pending);
  if (state === 'disabled') return null;
  const icon = state === 'syncing' ? RefreshCw : state === 'offline' ? CloudOff : state === 'error' ? CloudExclamationPoint : Cloud;
  const color =
    state === 'error' ? theme.colors.danger : state === 'offline' ? theme.colors.textTertiary : theme.colors.textSecondary;
  const label =
    state === 'syncing'
      ? 'Syncing'
      : state === 'offline'
        ? `Offline${pending ? `, ${pending} changes waiting` : ''}`
        : state === 'error'
          ? 'Sync problem'
          : 'Synced';
  return (
    <IconButton
      icon={icon}
      iconColor={color}
      variant="plain"
      accessibilityLabel={label}
      badge={state !== 'syncing' && pending > 0 ? pending : undefined}
      onPress={() => router.push('/settings/sync')}
    />
  );
}
