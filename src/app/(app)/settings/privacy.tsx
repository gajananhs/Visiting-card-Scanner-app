import { getRecordingPermissionsAsync } from 'expo-audio';
import { Camera } from 'expo-camera';
import * as Contacts from 'expo-contacts';
import { router, useFocusEffect } from 'expo-router';
import { Bell, BookUser, Camera as CameraIcon, FileSpreadsheet, HardDrive, Mic, Trash } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { Badge, GroupLabel, ListGroup, ListRow, Screen, ScreenHeader, Text } from '@/components/ui';
import { wipeLocalData } from '@/features/account';
import { getNotificationPermission } from '@/features/reminders/notifications';
import { storageUsage } from '@/services/files';
import { confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';

type Perm = 'granted' | 'denied' | 'undetermined' | 'unknown';

interface Perms {
  camera: Perm;
  contacts: Perm;
  microphone: Perm;
  notifications: Perm;
}

const toPerm = (r: { granted: boolean; canAskAgain?: boolean } | null): Perm =>
  !r ? 'unknown' : r.granted ? 'granted' : r.canAskAgain === false ? 'denied' : 'undetermined';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function PrivacySettings() {
  const [perms, setPerms] = useState<Perms>({ camera: 'unknown', contacts: 'unknown', microphone: 'unknown', notifications: 'unknown' });
  const [usage, setUsage] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const safe = <T,>(p: Promise<T>) => p.catch(() => null);
      void Promise.all([
        safe(Camera.getCameraPermissionsAsync()),
        safe(Contacts.getPermissionsAsync()),
        safe(getRecordingPermissionsAsync()),
        safe(getNotificationPermission()),
      ]).then(([cam, con, mic, notif]) =>
        setPerms({
          camera: toPerm(cam),
          contacts: toPerm(con),
          microphone: toPerm(mic),
          notifications: (notif as Perm | null) ?? 'unknown',
        }),
      );
      try {
        setUsage(storageUsage());
      } catch {
        setUsage(0);
      }
    }, []),
  );

  const badge = (p: Perm) =>
    p === 'granted' ? (
      <Badge label="Allowed" tone="success" />
    ) : p === 'denied' ? (
      <Badge label="Blocked" tone="danger" />
    ) : (
      <Badge label="Not asked" tone="neutral" />
    );

  const deleteAll = async () => {
    const ok = await confirm({
      title: 'Delete all data on this phone?',
      message:
        'Contacts, card images, notes, voice notes, events, follow-ups and your digital cards will be removed from this device. Data already backed up to your account is not affected.',
      confirmLabel: 'Delete everything',
      destructive: true,
    });
    if (!ok) return;
    const sure = await confirm({ title: 'This cannot be undone', confirmLabel: 'Delete', destructive: true });
    if (!sure) return;
    try {
      await wipeLocalData();
      useSettingsStore.getState().reset();
      toast.success('All local data deleted');
      router.replace('/');
    } catch {
      toast.error("Couldn't delete local data.");
    }
  };

  return (
    <Screen header={<ScreenHeader variant="inline" back="back" title="Privacy & data" />}>
      <Text variant="footnote" color="textSecondary" style={styles.lead}>
        Cards are read on your phone. Nothing is uploaded unless you sign in to back up, and your public card only shows
        the fields you mark as public.
      </Text>

      <GroupLabel title="Permissions" />
      <ListGroup>
        <ListRow icon={CameraIcon} title="Camera" subtitle="Scan cards and QR codes" trailing={badge(perms.camera)} onPress={() => void Linking.openSettings()} />
        <ListRow icon={BookUser} title="Contacts" subtitle="Save to phone, import from phone" trailing={badge(perms.contacts)} onPress={() => void Linking.openSettings()} />
        <ListRow icon={Mic} title="Microphone" subtitle="Voice notes" trailing={badge(perms.microphone)} onPress={() => void Linking.openSettings()} />
        <ListRow icon={Bell} title="Notifications" subtitle="Follow-up reminders" trailing={badge(perms.notifications)} onPress={() => void Linking.openSettings()} />
      </ListGroup>
      <Text variant="caption" color="textTertiary" style={styles.hint}>
        Tap a permission to change it in system settings. Location is never requested.
      </Text>

      <GroupLabel title="Your data" style={styles.group} />
      <ListGroup>
        <ListRow icon={HardDrive} title="Photos & voice notes" value={formatBytes(usage)} />
        <ListRow icon={FileSpreadsheet} title="Export your data" subtitle="CSV or vCard — you own your contacts" chevron onPress={() => router.push('/data')} />
        <ListRow icon={Trash} title="Delete all data on this phone" destructive onPress={() => void deleteAll()} />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { marginBottom: 18 },
  hint: { marginTop: 8, paddingHorizontal: 4 },
  group: { marginTop: 26 },
});
