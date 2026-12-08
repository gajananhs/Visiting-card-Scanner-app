import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { ScalePressable } from './Pressable';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  icon?: LucideIcon;
  /** Small coloured dot before the label (tags). */
  dotColor?: string;
  trailingIcon?: LucideIcon;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Chip({
  label,
  selected,
  onPress,
  onLongPress,
  icon: Icon,
  dotColor,
  trailingIcon: Trailing,
  size = 'md',
  style,
  accessibilityLabel,
}: ChipProps) {
  const theme = useTheme();
  const c = theme.colors;
  const fg = selected ? c.onPrimary : c.text;
  const content = (
    <>
      {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
      {Icon ? <Icon size={14} color={fg} strokeWidth={2.2} /> : null}
      <Text variant={size === 'sm' ? 'caption' : 'footnote'} weight="medium" style={{ color: fg }} numberOfLines={1}>
        {label}
      </Text>
      {Trailing ? <Trailing size={14} color={selected ? fg : c.textTertiary} strokeWidth={2.2} /> : null}
    </>
  );
  const chipStyle = [
    styles.base,
    {
      height: size === 'sm' ? 26 : 34,
      paddingHorizontal: size === 'sm' ? 9 : 13,
      backgroundColor: selected ? c.primary : c.surface,
      borderColor: selected ? c.primary : c.border,
    },
    style,
  ];

  if (!onPress && !onLongPress) return <View style={chipStyle}>{content}</View>;
  return (
    <ScalePressable
      onPress={onPress}
      onLongPress={onLongPress}
      haptic="selection"
      scaleTo={0.95}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      style={chipStyle}
    >
      {content}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
