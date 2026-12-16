import { Redirect, Stack } from 'expo-router';

import { AccountDataGate } from '@/features/auth/AccountDataGate';
import { PendingInviteHandler } from '@/features/events/shared/PendingInviteHandler';
import { useAuthStore } from '@/stores/authStore';
import { useTheme } from '@/theme';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

/**
 * Every screen of the app. Reachable only with an active Clerk session (the
 * root navigator also guards this group); if the session ends — sign-out,
 * expiry or revocation — the person is sent back to sign in.
 */
export default function AppLayout() {
  const theme = useTheme();
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  if (!signedIn) return <Redirect href="/onboarding" />;

  const modal = { presentation: 'modal' as const };
  return (
    <AccountDataGate>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'default',
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="scan/camera"
          options={{ presentation: 'fullScreenModal', animation: 'fade', contentStyle: { backgroundColor: '#000' } }}
        />
        <Stack.Screen name="scan/review" options={{ gestureEnabled: false }} />
        <Stack.Screen name="contact/new" options={modal} />
        <Stack.Screen name="contact/[id]/edit" options={modal} />
        <Stack.Screen name="contact/[id]/note" options={modal} />
        <Stack.Screen name="contact/[id]/activity" options={modal} />
        <Stack.Screen name="contact/[id]/message" options={modal} />
        <Stack.Screen name="templates" options={modal} />
        <Stack.Screen name="contact/merge" options={modal} />
        <Stack.Screen name="reminders/edit" options={modal} />
        <Stack.Screen name="follow-up/new" options={modal} />
        <Stack.Screen name="events/edit" options={modal} />
        <Stack.Screen name="events/invite/[id]" options={modal} />
        <Stack.Screen name="events/shared/contact/edit" options={modal} />
        <Stack.Screen name="cards/[id]/share" options={modal} />
        <Stack.Screen name="tags" options={modal} />
      </Stack>
      <PendingInviteHandler />
    </AccountDataGate>
  );
}
