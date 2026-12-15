import { useFocusEffect } from 'expo-router';
import { BellOff } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, GroupLabel, ListGroup, Screen, ScreenHeader, Text, ToggleRow } from '@/components/ui';
import {
  ensureNotificationPermission,
  getNotificationPermission,
  type PermissionState,
} from '@/features/reminders/notifications';
import { reconcileReminderNotifications } from '@/features/reminders/service';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme';

const HOURS = [8, 9, 10, 11, 14, 17, 19];
const DAYS = [1, 2, 3, 5, 7];

const hourLabel = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;

export default function NotificationSettings() {
  const theme = useTheme();
  const enabled = useSettingsStore((s) => s.remindersEnabled);
  const hour = useSettingsStore((s) => s.reminderHour);
  const days = useSettingsStore((s) => s.defaultFollowUpDays);
  const set = useSettingsStore((s) => s.set);
  const [permission, setPermission] = useState<PermissionState>('undetermined');

  useFocusEffect(
    useCallback(() => {
      void getNotificationPermission().then(setPermission);
    }, []),
  );

  const toggle = async (value: boolean) => {
    set('remindersEnabled', value);
    if (value) setPermission((await ensureNotificationPermission()) ? 'granted' : await getNotificationPermission());
    await reconcileReminderNotifications().catch(() => {});
  };

  return (
    <Screen header={<ScreenHeader variant="inline" back="back" title="Notifications" />}>
      {enabled && permission === 'denied' ? (
        <Card padded style={[styles.warning, { borderColor: theme.colors.warning }]}>
          <BellOff size={18} color={theme.colors.warning} />
          <View style={styles.flex}>
            <Text variant="subhead" weight="semibold">
              Notifications are blocked
            </Text>
            <Text variant="footnote" color="textSecondary">
              Allow notifications for Event Card Scanner in system settings to get follow-up reminders.
            </Text>
            <Button label="Open settings" variant="secondary" size="sm" onPress={() => void Linking.openSettings()} style={styles.warningButton} />
          </View>
        </Card>
      ) : null}

      <ListGroup>
        <ToggleRow
          title="Follow-up reminders"
          subtitle="Local notifications — they work offline and never use a server"
          value={enabled}
          onValueChange={(v) => void toggle(v)}
        />
      </ListGroup>

      <GroupLabel title="Remind me at" style={styles.group} />
      <View style={styles.chips}>
        {HOURS.map((h) => (
          <Chip key={h} label={hourLabel(h)} selected={hour === h} onPress={() => set('reminderHour', h)} />
        ))}
      </View>

      <GroupLabel title="Default follow-up at events" style={styles.group} />
      <View style={styles.chips}>
        {DAYS.map((d) => (
          <Chip key={d} label={d === 1 ? 'Next day' : `${d} days`} selected={days === d} onPress={() => set('defaultFollowUpDays', d)} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  warning: { flexDirection: 'row', gap: 12, borderWidth: 1, marginBottom: 18 },
  warningButton: { alignSelf: 'flex-start', marginTop: 8 },
  group: { marginTop: 26 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
