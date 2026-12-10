// Import each weight from its own entry point: the package index references all
// 18 Inter files, which would ship ~6 MB of unused fonts in every build.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { StartupError } from '@/components/StartupError';
import { DialogHost, ToastHost } from '@/components/ui';
import { initDatabase } from '@/db';
import { configureNotifications } from '@/features/reminders/notifications';
import { listenForReminderResponses, reconcileReminderNotifications } from '@/features/reminders/service';
import { startSyncService } from '@/features/sync/syncService';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { ThemeProvider, useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 250, fade: true });

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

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

  useEffect(() => useAuthStore.getState().init(), []);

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

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ThemeProvider>
          {dbError ? <StartupError error={dbError} /> : <RootNavigator />}
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const theme = useTheme();
  const modal = { presentation: 'modal' as const };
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
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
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
        <Stack.Screen name="events/edit" options={modal} />
        <Stack.Screen name="cards/[id]/share" options={modal} />
        <Stack.Screen name="auth/sign-in" options={modal} />
        <Stack.Screen name="tags" options={modal} />
      </Stack>
      <DialogHost />
      <ToastHost />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
