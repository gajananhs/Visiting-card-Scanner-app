import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { ScalePressable } from './Pressable';
import { Text } from './Text';

export interface SegmentedControlProps<T extends string> {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
  /** Dark variant used on the camera screen. */
  onDark?: boolean;
}

export function SegmentedControl<T extends string>({ options, value, onChange, style, onDark }: SegmentedControlProps<T>) {
  const theme = useTheme();
  const c = theme.colors;
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width > 0 ? (width - 6) / options.length : 0;

  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(index * segment, theme.motion.spring) }],
  }));

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[
        styles.track,
        { backgroundColor: onDark ? 'rgba(255,255,255,0.12)' : c.surfaceMuted, borderRadius: theme.radii.md },
        style,
      ]}
    >
      {segment > 0 ? (
        <Animated.View
          style={[
            styles.thumb,
            {
              width: segment,
              borderRadius: theme.radii.md - 3,
              backgroundColor: onDark ? 'rgba(255,255,255,0.92)' : c.surface,
            },
            !onDark && theme.shadows.xs,
            thumb,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <ScalePressable
            key={o.value}
            scaleTo={0.96}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (!active) {
                haptics.selection();
                onChange(o.value);
              }
            }}
            style={styles.segment}
          >
            <Text
              variant="footnote"
              weight={active ? 'semibold' : 'medium'}
              style={{ color: onDark ? (active ? '#14161A' : 'rgba(255,255,255,0.8)') : active ? c.text : c.textSecondary }}
            >
              {o.label}
            </Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 3, height: 40 },
  thumb: { position: 'absolute', top: 3, bottom: 3, left: 3 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
