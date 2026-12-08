import { router, useLocalSearchParams } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EmptyState, Screen, ScreenHeader, Text } from '@/components/ui';
import { supabase } from '@/services/supabase/client';
import { exchangeOAuthCode } from '@/services/supabase/oauth';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

/**
 * Landing route for the Google sign-in redirect (`tessera://auth/callback?code=…`).
 * Uses the PKCE flow: the link carries a one-time `code` that is exchanged for a
 * session on this device. The exchange is shared with the in-app browser result,
 * so the code is only ever spent once.
 */
export default function AuthCallback() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [failed, setFailed] = useState(false);

  const linkError = !supabase
    ? 'Cloud sync is not configured for this build.'
    : params.error_description
      ? params.error_description
      : !params.code
        ? 'This link is incomplete or has already been used.'
        : null;

  useEffect(() => {
    if (linkError || !params.code) return;
    exchangeOAuthCode(params.code)
      .then(() => {
        toast.success('Signed in');
        router.replace('/');
      })
      .catch(() => setFailed(true));
  }, [linkError, params.code]);

  if (linkError || failed) {
    return (
      <Screen header={<ScreenHeader variant="inline" back="close" onBack={() => router.replace('/')} title="Account" />}>
        <EmptyState
          icon={TriangleAlert}
          title="Sign-in didn't finish"
          message={linkError ?? 'Please try signing in with Google again.'}
          actionLabel="Back to sign in"
          onAction={() => router.replace('/auth/sign-in')}
        />
      </Screen>
    );
  }

  return (
    <Screen header={<ScreenHeader variant="inline" back="close" onBack={() => router.replace('/')} title="Account" />}>
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.accent} />
        <Text variant="subhead" color="textSecondary">
          Signing you in…
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', gap: 12, paddingTop: 80 } });
