// Import each weight from its own entry point: the package index references all
// 18 Inter files, which would ship ~6 MB of unused fonts in every build.
import { ClerkProvider } from '@clerk/expo';
import { resourceCache } from '@clerk/expo/resource-cache';
import { tokenCache } from '@clerk/expo/token-cache';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RootNavigator } from '@/components/navigation/RootNavigator';
import { StartupError } from '@/components/StartupError';
import { initDatabase } from '@/db';
import { ClerkAuthBridge } from '@/features/auth/ClerkAuthBridge';
import { gateFor, type GateState } from '@/features/auth/gate';
import { useDeferredInviteCapture } from '@/features/events/shared/useDeferredInviteCapture';
import { configureNotifications } from '@/features/reminders/notifications';
import { listenForReminderResponses, reconcileReminderNotifications } from '@/features/reminders/service';
import { startSyncService } from '@/features/sync/syncService';
import { clerkPublishableKey, isClerkConfigured } from '@/services/clerk';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { ThemeProvider } from '@/theme';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 250, fade: true });

export const unstable_settings = {
  initialRouteName: '(app)',
};

/** How long to wait for Clerk to restore a saved session before showing sign-in. */
const AUTH_RESTORE_TIMEOUT_MS = 10_000;

const subscribeToHydration = (onChange: () => void) => useSettingsStore.persist.onFinishHydration(onChange);
const isHydrated = () => useSettingsStore.persist.hasHydrated();

function useSettingsHydrated(): boolean {
  return useSyncExternalStore(subscribeToHydration, isHydrated);
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const settingsReady = useSettingsHydrated();
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<Error | null>(null);

  useEffect(() => {
    initDatabase()
      .then(() => setDbReady(true))
      .catch((e: unknown) => setDbError(e instanceof Error ? e : new Error(String(e))));
  }, []);

  useEffect(() => {
    if (!dbReady) return;
    const stopSync = startSyncService();
    let stopReminders: () => void = () => {};
    void configureNotifications().then(() => {
      stopReminders = listenForReminderResponses();
      void reconcileReminderNotifications().catch(() => {});
    });
    return () => {
      stopSync();
      stopReminders();
    };
  }, [dbReady]);

  const ready = (fontsLoaded || Boolean(fontError)) && settingsReady && (dbReady || Boolean(dbError));
  const gate = useGate(ready);
  useDeferredInviteCapture(ready && dbReady);

  // The splash stays up while Clerk restores a saved session, so a signed-in
  // person never sees the sign-in screen flash by.
  useEffect(() => {
    if (ready && (gate !== 'loading' || dbError)) SplashScreen.hide();
  }, [ready, gate, dbError]);

  if (!ready) return null;

  return (
    <AuthProvider>
      <GestureHandlerRootView style={styles.flex}>
        <SafeAreaProvider>
          <ThemeProvider>
            {dbError ? <StartupError error={dbError} /> : <RootNavigator gate={gate} />}
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </AuthProvider>
  );
}

function useGate(started: boolean): GateState {
  const status = useAuthStore((s) => s.status);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => setTimedOut(true), AUTH_RESTORE_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [started]);
  return gateFor(status, { clerkConfigured: isClerkConfigured, timedOut });
}

/**
 * Clerk session for the whole app (Google sign-in is required). The session is
 * kept in the encrypted secure store, so it survives restarts, and Clerk's
 * resource cache lets a signed-in person open the app offline. Without a
 * publishable key nobody can sign in and the app stays on the sign-in screen.
 */
function AuthProvider({ children }: { children: ReactNode }) {
  if (!isClerkConfigured) return children;
  return (
    <ClerkProvider publishableKey={clerkPublishableKey} tokenCache={tokenCache} __experimental_resourceCache={resourceCache}>
      <ClerkAuthBridge />
      {children}
    </ClerkProvider>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
