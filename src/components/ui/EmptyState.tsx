import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { Button } from './Button';
import { Text } from './Text';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Friendly empty state: a layered "stack of cards" motif behind the icon gives
 * every empty screen the same recognisable visual language.
 */
export function EmptyState({
  icon: Icon,
  title,
  message,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  compact,
  style,
}: EmptyStateProps) {
  const theme = useTheme();
  const c = theme.colors;
  const size = compact ? 64 : 84;

  return (
    <Animated.View entering={FadeIn.duration(260)} style={[styles.container, compact && styles.compact, style]}>
      <View style={{ width: size + 28, height: size + 18, alignItems: 'center', justifyContent: 'center' }}>
        <View
          style={[
            styles.back,
            {
              width: size,
              height: size * 0.72,
              borderRadius: 14,
              backgroundColor: c.surfaceMuted,
              borderColor: c.border,
              transform: [{ rotate: '-8deg' }, { translateX: -10 }, { translateY: 2 }],
            },
          ]}
        />
        <View
          style={[
            styles.back,
            {
              width: size,
              height: size * 0.72,
              borderRadius: 14,
              backgroundColor: c.surface,
              borderColor: c.border,
              transform: [{ rotate: '6deg' }, { translateX: 10 }],
            },
            theme.shadows.sm,
          ]}
        />
        <View
          style={[
            styles.front,
            {
              width: size * 0.62,
              height: size * 0.62,
              borderRadius: size * 0.31,
              backgroundColor: c.accentSoft,
            },
          ]}
        >
          <Icon size={size * 0.3} color={c.accent} strokeWidth={2} />
        </View>
      </View>
      <View style={styles.copy}>
        <Text variant={compact ? 'title3' : 'title2'} align="center">
          {title}
        </Text>
        {message ? (
          <Text variant="callout" color="textSecondary" align="center" style={styles.message}>
            {message}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <View style={styles.actions}>
          <Button label={actionLabel} onPress={onAction} />
          {secondaryLabel && onSecondary ? <Button label={secondaryLabel} variant="ghost" onPress={onSecondary} /> : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 28, gap: 18 },
  compact: { paddingVertical: 24, gap: 12 },
  back: { position: 'absolute', borderWidth: StyleSheet.hairlineWidth },
  front: { alignItems: 'center', justifyContent: 'center' },
  copy: { gap: 6, alignItems: 'center', maxWidth: 320 },
  message: { marginTop: 2 },
  actions: { alignItems: 'center', gap: 4, marginTop: 4 },
});
