import type { LucideIcon } from 'lucide-react-native';
import { Platform, Switch } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { ListRow } from './ListRow';

export function Toggle({ value, onValueChange, accessibilityLabel }: { value: boolean; onValueChange: (v: boolean) => void; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  return (
    <Switch
      value={value}
      accessibilityLabel={accessibilityLabel}
      onValueChange={(v) => {
        haptics.selection();
        onValueChange(v);
      }}
      trackColor={{ true: colors.accent, false: colors.borderStrong }}
      thumbColor={Platform.OS === 'android' ? colors.surface : undefined}
      ios_backgroundColor={colors.borderStrong}
    />
  );
}

export function ToggleRow({
  title,
  subtitle,
  icon,
  value,
  onValueChange,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      icon={icon}
      numberOfLines={2}
      trailing={<Toggle value={value} onValueChange={onValueChange} accessibilityLabel={title} />}
    />
  );
}
