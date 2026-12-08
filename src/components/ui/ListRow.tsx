import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconTint?: string;
  iconBackground?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  value?: string;
  chevron?: boolean;
  destructive?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  numberOfLines?: number;
}

/** Standard settings/detail row. Group several inside `<ListGroup>`. */
export function ListRow({
  title,
  subtitle,
  icon: Icon,
  iconTint,
  iconBackground,
  leading,
  trailing,
  value,
  chevron,
  destructive,
  onPress,
  onLongPress,
  style,
  accessibilityHint,
  numberOfLines = 1,
}: ListRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const tint = destructive ? c.danger : (iconTint ?? c.text);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.surfacePressed : 'transparent' }, style]}
    >
      {leading}
      {Icon ? (
        <View style={[styles.icon, { backgroundColor: iconBackground ?? c.surfaceMuted }]}>
          <Icon size={17} color={tint} strokeWidth={2} />
        </View>
      ) : null}
      <View style={styles.body}>
        <Text variant="callout" weight="medium" color={destructive ? 'danger' : 'text'} numberOfLines={numberOfLines}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="textSecondary" numberOfLines={numberOfLines}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="footnote" color="textTertiary" numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {chevron ? <ChevronRight size={18} color={c.textTertiary} strokeWidth={2} /> : null}
    </Pressable>
  );
}

export function ListGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const items = Array.isArray(children) ? children.filter(Boolean) : [children];
  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {items.map((child, i) => (
        <View key={i}>
          {i > 0 ? (
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border, marginLeft: 16 }} />
          ) : null}
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 54,
  },
  icon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 1 },
  value: { maxWidth: '45%' },
});
