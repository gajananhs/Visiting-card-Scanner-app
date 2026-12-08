import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { hitTarget, useTheme } from '@/theme';

import { ScalePressable } from './Pressable';
import { Text } from './Text';

export interface IconButtonProps {
  icon: LucideIcon;
  onPress?: () => void;
  accessibilityLabel: string;
  variant?: 'plain' | 'filled' | 'outline' | 'glass' | 'accent';
  size?: number;
  iconColor?: string;
  badge?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function IconButton({
  icon: Icon,
  onPress,
  accessibilityLabel,
  variant = 'plain',
  size = 40,
  iconColor,
  badge,
  disabled,
  style,
  testID,
}: IconButtonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const bg =
    variant === 'filled'
      ? c.surfaceMuted
      : variant === 'outline'
        ? c.surface
        : variant === 'glass'
          ? 'rgba(255,255,255,0.14)'
          : variant === 'accent'
            ? c.accentSoft
            : 'transparent';
  const fg = iconColor ?? (variant === 'glass' ? '#FFFFFF' : variant === 'accent' ? c.accent : c.text);
  const pad = Math.max(0, (hitTarget - size) / 2);

  return (
    <ScalePressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      haptic="selection"
      accessibilityLabel={accessibilityLabel}
      hitSlop={pad}
      scaleTo={0.9}
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderWidth: variant === 'outline' ? StyleSheet.hairlineWidth : 0,
          borderColor: c.borderStrong,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Icon size={Math.round(size * 0.5)} color={fg} strokeWidth={2} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.surface }]}>
          <Text variant="caption" weight="semibold" style={{ color: '#fff', fontSize: 10, lineHeight: 12 }}>
            {badge > 99 ? '99+' : badge}
          </Text>
        </View>
      ) : null}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
