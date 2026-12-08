import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { Button, GroupLabel, ListGroup, ListRow, Screen, ScreenHeader, Text, TextField } from '@/components/ui';
import { deleteAccount } from '@/features/account';
import { useDisplayName } from '@/hooks/useDisplayName';
import { useAuthStore } from '@/stores/authStore';
import { confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';

const schema = z.object({ name: z.string().trim().min(1, 'Enter your name').max(80, 'That name is too long') });
type Form = z.infer<typeof schema>;

export default function AccountSettings() {
  const user = useAuthStore((s) => s.user);
  const updateDisplayName = useAuthStore((s) => s.updateDisplayName);
  const sendPasswordReset = useAuthStore((s) => s.sendPasswordReset);
  const setSetting = useSettingsStore((s) => s.set);
  const name = useDisplayName();
  const { control, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { name } });

  const save = handleSubmit(async ({ name: next }) => {
    try {
      setSetting('localDisplayName', next.trim());
      if (user) await updateDisplayName(next);
      toast.success('Name updated');
      router.back();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update your name.");
    }
  });

  const resetPassword = async () => {
    if (!user?.email) return;
    try {
      await sendPasswordReset(user.email);
      toast.success('Password reset email sent');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send the email.");
    }
  };

  const onDelete = async () => {
    const ok = await confirm({
      title: 'Delete your account?',
      message:
        'Your account, backed-up contacts, card images, voice notes and public card links are permanently deleted from the cloud and from this phone.',
      confirmLabel: 'Delete account',
      destructive: true,
    });
    if (!ok) return;
    const sure = await confirm({
      title: 'Are you absolutely sure?',
      message: 'Shared QR codes and links will stop working. Export your contacts first if you want to keep them.',
      confirmLabel: 'Delete permanently',
      destructive: true,
    });
    if (!sure) return;
    try {
      await deleteAccount();
      toast.success('Account deleted');
      router.replace('/onboarding');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete the account.");
    }
  };

  return (
    <Screen keyboard header={<ScreenHeader variant="inline" back="back" title="Account" />}>
      <View style={styles.form}>
        <Controller
          control={control}
          name="name"
          render={({ field, fieldState }) => (
            <TextField
              label="Your name"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              autoCapitalize="words"
              autoComplete="name"
              error={fieldState.error?.message}
              returnKeyType="done"
              onSubmitEditing={() => void save()}
            />
          )}
        />
        <Button label="Save" variant="primary" onPress={() => void save()} loading={formState.isSubmitting} />
      </View>

      {user ? (
        <>
          <GroupLabel title="Sign-in" style={styles.group} />
          <ListGroup>
            <ListRow title="Email" value={user.email ?? ''} />
            <ListRow title="Reset password" subtitle="We'll email you a secure link" chevron onPress={() => void resetPassword()} />
          </ListGroup>
          <GroupLabel title="Danger zone" style={styles.group} />
          <ListGroup>
            <ListRow title="Delete account" subtitle="Permanently removes your cloud data" destructive onPress={() => void onDelete()} />
          </ListGroup>
        </>
      ) : (
        <Text variant="footnote" color="textSecondary" style={styles.group}>
          You're using Tessera without an account. Your name is stored only on this phone.
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, marginTop: 4 },
  group: { marginTop: 28 },
});
