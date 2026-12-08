import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { CloudOff, Lock, Mail, User } from 'lucide-react-native';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { Button, EmptyState, Screen, ScreenHeader, SegmentedControl, Text, TextField } from '@/components/ui';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const schema = z
  .object({
    mode: z.enum(['signIn', 'signUp']),
    name: z.string().trim(),
    email: z.string().trim().regex(EMAIL, 'Enter a valid email address'),
    password: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'signUp' && !v.name) ctx.addIssue({ code: 'custom', path: ['name'], message: 'Enter your name' });
    if (v.mode === 'signUp' && v.password.length < 8)
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Use at least 8 characters' });
    if (v.mode === 'signIn' && !v.password) ctx.addIssue({ code: 'custom', path: ['password'], message: 'Enter your password' });
  });
type Form = z.infer<typeof schema>;

export default function SignIn() {
  const theme = useTheme();
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const sendPasswordReset = useAuthStore((s) => s.sendPasswordReset);
  const localName = useSettingsStore((s) => s.localDisplayName);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const { control, handleSubmit, setValue, getValues, formState, setError } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { mode: 'signIn', name: localName, email: '', password: '' },
  });
  const mode = useWatch({ control, name: 'mode' });

  const submit = handleSubmit(async (v) => {
    try {
      if (v.mode === 'signIn') {
        await signIn(v.email, v.password);
        toast.success('Signed in — syncing your contacts');
        router.back();
      } else {
        const { needsConfirmation } = await signUp(v.email, v.password, v.name);
        if (needsConfirmation) setSentTo(v.email.trim());
        else {
          toast.success('Account created');
          router.back();
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Something went wrong.');
    }
  });

  const forgot = async () => {
    const email = getValues('email').trim();
    if (!EMAIL.test(email)) {
      setError('email', { message: 'Enter your email first, then tap “Forgot password”' });
      return;
    }
    try {
      await sendPasswordReset(email);
      toast.success('Check your email for a reset link');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send the email.");
    }
  };

  const header = <ScreenHeader variant="inline" back="close" title={mode === 'signIn' ? 'Sign in' : 'Create account'} />;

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

  if (sentTo) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={Mail}
          title="Confirm your email"
          message={`We sent a link to ${sentTo}. Open it on this phone to finish creating your account.`}
          actionLabel="Done"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen keyboard header={header}>
      <View style={styles.body}>
        <Text variant="body" color="textSecondary">
          Back up your contacts, use them on another phone and share your digital card by link. Tessera keeps working
          offline either way.
        </Text>
        <SegmentedControl
          options={[
            { label: 'Sign in', value: 'signIn' },
            { label: 'Create account', value: 'signUp' },
          ]}
          value={mode}
          onChange={(m) => setValue('mode', m as Form['mode'])}
        />
        {mode === 'signUp' ? (
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <TextField
                label="Name"
                icon={User}
                value={field.value}
                onChangeText={field.onChange}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                error={fieldState.error?.message}
              />
            )}
          />
        ) : null}
        <Controller
          control={control}
          name="email"
          render={({ field, fieldState }) => (
            <TextField
              label="Email"
              icon={Mail}
              value={field.value}
              onChangeText={field.onChange}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field, fieldState }) => (
            <TextField
              label="Password"
              icon={Lock}
              value={field.value}
              onChangeText={field.onChange}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
              error={fieldState.error?.message}
              helper={mode === 'signUp' ? 'At least 8 characters' : undefined}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
            />
          )}
        />
        <Button
          label={mode === 'signIn' ? 'Sign in' : 'Create account'}
          variant="primary"
          size="lg"
          fullWidth
          loading={formState.isSubmitting}
          onPress={() => void submit()}
        />
        {mode === 'signIn' ? <Button label="Forgot password?" variant="ghost" onPress={() => void forgot()} /> : null}
        <Text variant="caption" color="textTertiary" align="center" style={{ marginTop: theme.spacing.sm }}>
          Contacts you added before signing in are uploaded to your account when you sign in.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ body: { gap: 16, paddingTop: 4 } });
