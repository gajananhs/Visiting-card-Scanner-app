import { CalendarCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme';

import { publicInvitationPreview } from './api';
import { usePendingInviteStore } from './deferred';

/**
 * Shown on the sign-in screen when the app holds an invitation (opened from a
 * link or recovered after install), so the person knows why to sign in and
 * what happens next.
 */
export function PendingInviteBanner() {
  const theme = useTheme();
  const pending = usePendingInviteStore((s) => s.pending);
  const token = pending?.token ?? null;
  const [loaded, setLoaded] = useState<{ token: string; name: string | null; usable: boolean } | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    publicInvitationPreview(token).then(
      (p) => live && setLoaded({ token, name: p.status === 'valid' ? p.event.name : null, usable: p.status === 'valid' }),
      () => live && setLoaded({ token, name: null, usable: true }),
    );
    return () => {
      live = false;
    };
  }, [token]);

  if (!pending) return null;
  const info = loaded?.token === pending.token ? loaded : null;
  const what = info?.name ? `“${info.name}”` : 'an event';
  const body = info && !info.usable
    ? 'Sign in to see the details of your invitation.'
    : pending.autoJoin
      ? `Sign in with Google and you'll be added to ${what} automatically.`
      : `Sign in with Google to see the invitation to ${what} and choose whether to join.`;

  return (
    <View
      style={[styles.banner, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radii.md }]}
      accessibilityLiveRegion="polite"
      testID="pending-invite-banner"
    >
      <CalendarCheck size={18} color={theme.colors.accent} />
      <View style={styles.flex}>
        <Text variant="footnote" weight="semibold">
          You have an event invitation
        </Text>
        <Text variant="footnote">{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: 10, padding: 12, alignItems: 'flex-start' },
  flex: { flex: 1, gap: 2 },
});
