import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Screen, Text } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { useTheme } from '@/theme';

/**
 * Landing route for `tessera://auth/callback`, where Clerk returns the browser
 * after Google. The in-app browser session normally hands the result straight
 * to the sign-in screen; on some Android devices the link also opens the app,
 * which lands here. Clerk finishes the session itself, so this only waits for
 * the auth state to settle and leaves.
 */
export default function AuthCallback() {
  const theme = useTheme();
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status === 'initializing') return;
    const t = setTimeout(() => {
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }, 300);
    return () => clearTimeout(t);
  }, [status]);

  return (
    <Screen>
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
