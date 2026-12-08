import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type Theme } from '@/theme';

import { ScalePressable } from './Pressable';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
}

const heights: Record<ButtonSize, number> = { sm: 36, md: 46, lg: 54 };
const paddings: Record<ButtonSize, number> = { sm: 14, md: 18, lg: 22 };

function palette(theme: Theme, variant: ButtonVariant) {
  const c = theme.colors;
  switch (variant) {
    case 'primary':
      return { bg: c.primary, fg: c.onPrimary, border: c.primary };
    case 'accent':
      return { bg: c.accent, fg: c.onAccent, border: c.accent };
    case 'secondary':
      return { bg: c.surface, fg: c.text, border: c.borderStrong };
    case 'ghost':
      return { bg: 'transparent', fg: c.text, border: 'transparent' };
    case 'danger':
      return { bg: c.danger, fg: '#FFFFFF', border: c.danger };
    case 'dangerSoft':
      return { bg: c.dangerSoft, fg: c.danger, border: c.dangerSoft };
  }
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  loading,
  disabled,
  fullWidth,
  style,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const theme = useTheme();
  const p = palette(theme, variant);
  const inactive = disabled || loading;
  const iconSize = size === 'sm' ? 16 : 18;

  return (
    <ScalePressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      haptic={variant === 'ghost' ? false : 'tap'}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={[
        styles.base,
        {
          height: heights[size],
          paddingHorizontal: paddings[size],
          borderRadius: size === 'sm' ? theme.radii.sm + 2 : theme.radii.md,
          backgroundColor: p.bg,
          borderColor: p.border,
          opacity: disabled ? 0.45 : 1,
          alignSelf: fullWidth ? 'stretch' : 'auto',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon size={iconSize} color={p.fg} strokeWidth={2} /> : null}
          <Text
            variant={size === 'sm' ? 'footnote' : 'bodyStrong'}
            weight="semibold"
            style={{ color: p.fg }}
            numberOfLines={1}
          >
            {label}
          </Text>
          {IconRight ? <IconRight size={iconSize} color={p.fg} strokeWidth={2} /> : null}
        </View>
      )}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
