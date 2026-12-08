import { router, useLocalSearchParams } from 'expo-router';
import { KeyRound, TriangleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, EmptyState, Screen, ScreenHeader, Text, TextField } from '@/components/ui';
import { supabase } from '@/services/supabase/client';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

/**
 * Landing route for links in Supabase emails (sign-up confirmation and password
 * reset). Uses the PKCE flow: the link carries a one-time `code` that is
 * exchanged for a session on this device.
 */
export default function AuthCallback() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ code?: string; type?: string; error_description?: string }>();
  const [state, setState] = useState<'working' | 'recovery' | 'done' | 'error'>('working');
  const [message, setMessage] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Problems visible from the link itself are derived, not stored.
  const linkError = !supabase
    ? 'Cloud sync is not configured for this build.'
    : params.error_description
      ? params.error_description
      : !params.code
        ? 'This link is incomplete or has already been used.'
        : null;
  const view = linkError ? 'error' : state;

  useEffect(() => {
    if (linkError || !supabase || !params.code) return;
    supabase.auth
      .exchangeCodeForSession(params.code)
      .then(({ error }) => {
        if (error) throw error;
        if (params.type === 'recovery') setState('recovery');
        else {
          toast.success('Email confirmed — you are signed in');
          router.replace('/');
        }
      })
      .catch(() => {
        setState('error');
        setMessage('This link has expired. Request a new one from the sign-in screen.');
      });
  }, [linkError, params.code, params.type]);

  const savePassword = async () => {
    if (!supabase || password.length < 8) return;
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) return toast.error("Couldn't update your password. Try again.");
    toast.success('Password updated');
    router.replace('/');
  };

  return (
    <Screen keyboard header={<ScreenHeader variant="inline" back="close" onBack={() => router.replace('/')} title="Account" />}>
      {view === 'working' ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent} />
          <Text variant="subhead" color="textSecondary">
            Signing you in…
          </Text>
        </View>
      ) : view === 'recovery' ? (
        <View style={styles.form}>
          <EmptyState compact icon={KeyRound} title="Choose a new password" />
          <TextField
            label="New password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            helper="At least 8 characters"
          />
          <Button label="Save password" variant="primary" size="lg" fullWidth disabled={password.length < 8} loading={saving} onPress={() => void savePassword()} />
        </View>
      ) : (
        <EmptyState
          icon={TriangleAlert}
          title="That link didn't work"
          message={linkError ?? message ?? undefined}
          actionLabel="Go to sign in"
          onAction={() => router.replace('/auth/sign-in')}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 12, paddingTop: 80 },
  form: { gap: 16 },
});
