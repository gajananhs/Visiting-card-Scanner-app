import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorPalette } from '@/theme';

import { Text } from './Text';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

/** Background and foreground colour of each tone (badges, status icons, charts). */
export function toneColors(colors: ColorPalette, tone: BadgeTone): { bg: string; fg: string } {
  switch (tone) {
    case 'accent':
      return { bg: colors.accentSoft, fg: colors.accent };
    case 'success':
      return { bg: colors.successSoft, fg: colors.success };
    case 'warning':
      return { bg: colors.warningSoft, fg: colors.warning };
    case 'danger':
      return { bg: colors.dangerSoft, fg: colors.danger };
    case 'info':
      return { bg: colors.infoSoft, fg: colors.info };
    default:
      return { bg: colors.surfaceMuted, fg: colors.textSecondary };
  }
}

export function Badge({
  label,
  tone = 'neutral',
  icon: Icon,
  style,
  accessibilityLabel,
}: {
  label: string;
  tone?: BadgeTone;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View
      style={[styles.base, Icon ? styles.withIcon : null, { backgroundColor: t.bg }, style]}
      accessibilityLabel={accessibilityLabel}
    >
      {Icon ? <Icon size={12} color={t.fg} strokeWidth={2.25} /> : null}
      <Text variant="caption" weight="semibold" style={{ color: t.fg, flexShrink: 1 }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 6 },
});
