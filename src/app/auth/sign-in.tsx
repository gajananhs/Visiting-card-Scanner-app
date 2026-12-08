import { router } from 'expo-router';
import { CloudOff, LogIn } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, Screen, ScreenHeader, Text } from '@/components/ui';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

export default function SignIn() {
  const theme = useTheme();
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const [busy, setBusy] = useState(false);

  const header = <ScreenHeader variant="inline" back="close" title="Sign in" />;

  const onGoogle = async () => {
    setBusy(true);
    try {
      if (await signInWithGoogle()) {
        toast.success('Signed in — syncing your contacts');
        router.back();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={CloudOff}
          title="Cloud sync isn't set up"
          message="This build of Tessera has no Supabase project configured, so everything stays on this phone. Developers: add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (see docs/SUPABASE_SETUP.md)."
        />
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <View style={styles.body}>
        <Text variant="body" color="textSecondary">
          Back up your contacts, use them on another phone and share your digital card by link. Tessera keeps working
          offline either way.
        </Text>
        <Button
          label="Continue with Google"
          icon={LogIn}
          variant="primary"
          size="lg"
          fullWidth
          loading={busy}
          onPress={() => void onGoogle()}
        />
        <Text variant="caption" color="textTertiary" align="center" style={{ marginTop: theme.spacing.sm }}>
          New and returning users both use this button. Contacts you added before signing in are uploaded to your account.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ body: { gap: 16, paddingTop: 4 } });
