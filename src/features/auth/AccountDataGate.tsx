import { UserX } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { hasForeignData, removeForeignData } from '@/features/account/ownership';
import { deleteFileQuietly } from '@/services/files';
import { useAuthStore } from '@/stores/authStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

type Check = { userId: string; state: 'checking' | 'ok' | 'foreign' };

/**
 * Keeps each account's records apart on a shared phone. If this phone still
 * holds contacts, events, cards or documents of an account that signed out
 * here (kept with "Sign out, keep data on this phone"), the newly signed-in
 * account sees none of it: the app stays closed until that data is removed
 * from the phone (it remains backed up in its own account) or this person
 * signs out again.
 */
export function AccountDataGate({ children }: { children: ReactNode }) {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    hasForeignData(userId)
      .then((foreign) => live && setCheck({ userId, state: foreign ? 'foreign' : 'ok' }))
      // A failed check must not open other people's data: ask again on the next launch.
      .catch(() => live && setCheck({ userId, state: 'foreign' }));
    return () => {
      live = false;
    };
  }, [userId]);

  const current = check && check.userId === userId ? check.state : 'checking';
  if (current === 'ok') return children;
  if (current === 'checking') return <Centered><ActivityIndicator /></Centered>;

  const remove = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      const files = await removeForeignData(userId);
      files.forEach((uri) => deleteFileQuietly(uri));
      const { reconcileReminderNotifications } = await import('@/features/reminders/service');
      await reconcileReminderNotifications().catch(() => {});
      setCheck({ userId, state: 'ok' });
    } catch {
      toast.error("Couldn't remove the other account's data. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await useAuthStore.getState().signOut();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't sign out.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Centered>
      <UserX size={40} />
      <Text variant="title2" align="center" accessibilityRole="header">
        Data from another account
      </Text>
      <Text variant="body" color="textSecondary" align="center">
        This phone still has contacts, events or cards from an account that signed out here. They are backed up in that
        account, except changes that had not synced yet. Remove them from this phone to continue with your account.
      </Text>
      <View style={styles.actions}>
        <Button label="Remove and continue" variant="primary" size="lg" fullWidth loading={busy} onPress={() => void remove()} testID="remove-foreign-data" />
        <Button label="Sign out" variant="ghost" fullWidth disabled={busy} onPress={() => void signOut()} />
      </View>
    </Centered>
  );
}

function Centered({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.center, { backgroundColor: theme.colors.background, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 28 },
  actions: { alignSelf: 'stretch', gap: 6, marginTop: 12 },
});
