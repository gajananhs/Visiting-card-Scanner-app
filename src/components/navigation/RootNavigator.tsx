import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { DialogHost, ToastHost } from '@/components/ui';
import type { GateState } from '@/features/auth/gate';
import { useTheme } from '@/theme';

/**
 * Everything the app does lives in the `(app)` group, which exists only while
 * someone is signed in: a deep link to any screen in it (a contact, a card,
 * settings…) lands on onboarding instead while signed out. `(app)/_layout`
 * checks again, so the group never renders without a session.
 */
export function RootNavigator({ gate }: { gate: GateState }) {
  const theme = useTheme();
  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'default',
        }}
      >
        <Stack.Protected guard={gate === 'app'}>
          <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={gate !== 'app'}>
          <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Screen name="auth/callback" options={{ animation: 'fade' }} />
      </Stack>
      <DialogHost />
      <ToastHost />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
