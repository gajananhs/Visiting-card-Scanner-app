import { StyleSheet } from 'react-native';

import { OptionList } from '@/components/common/OptionList';
import { GroupLabel, ListGroup, Screen, ScreenHeader, ToggleRow } from '@/components/ui';
import { useSettingsStore, type ThemeMode } from '@/stores/settingsStore';

export default function AppearanceSettings() {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const haptics = useSettingsStore((s) => s.hapticsEnabled);
  const set = useSettingsStore((s) => s.set);
  return (
    <Screen header={<ScreenHeader variant="inline" back="back" title="Appearance" />}>
      <GroupLabel title="Theme" />
      <OptionList<ThemeMode>
        value={themeMode}
        onChange={(v) => set('themeMode', v)}
        options={[
          { value: 'light', label: 'Light', subtitle: 'The default, designed for daylight' },
          { value: 'dark', label: 'Dark' },
          { value: 'system', label: 'Match system' },
        ]}
      />
      <GroupLabel title="Feel" style={styles.group} />
      <ListGroup>
        <ToggleRow title="Haptic feedback" subtitle="Subtle vibrations on taps and saves" value={haptics} onValueChange={(v) => set('hapticsEnabled', v)} />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { marginTop: 26 } });
