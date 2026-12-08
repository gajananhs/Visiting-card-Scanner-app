import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { ScalePressable } from './Pressable';

export interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  padded?: boolean;
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/** Rounded surface container. Becomes pressable when `onPress` is given. */
export function Card({
  children,
  onPress,
  onLongPress,
  padded = true,
  elevated = false,
  style,
  accessibilityLabel,
  testID,
}: CardProps) {
  const theme = useTheme();
  const base: ViewStyle = {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    padding: padded ? theme.spacing.lg : 0,
    ...(elevated ? theme.shadows.sm : null),
  };

  if (onPress || onLongPress) {
    return (
      <ScalePressable
        testID={testID}
        onPress={onPress}
        onLongPress={onLongPress}
        scaleTo={0.985}
        accessibilityLabel={accessibilityLabel}
        style={[base, style]}
      >
        {children}
      </ScalePressable>
    );
  }
  return (
    <View testID={testID} style={[base, style]}>
      {children}
    </View>
  );
}
