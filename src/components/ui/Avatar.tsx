import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { hashString, initials } from '@/lib/strings';
import { avatarTints, useTheme } from '@/theme';

import { Text } from './Text';

export interface AvatarProps {
  name: string;
  uri?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** Rounded-square instead of circle (used for companies). */
  square?: boolean;
}

export function Avatar({ name, uri, size = 44, style, square }: AvatarProps) {
  const theme = useTheme();
  const tint = avatarTints[hashString(name || '?') % avatarTints.length];
  const radius = square ? size * 0.28 : size / 2;
  const fontSize = Math.max(11, Math.round(size * 0.38));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: theme.dark ? theme.colors.surfaceMuted : tint.bg,
        },
        style,
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: radius }}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <Text
          weight="semibold"
          style={{
            fontSize,
            lineHeight: Math.round(fontSize * 1.2),
            color: theme.dark ? theme.colors.text : tint.fg,
            letterSpacing: 0.2,
          }}
        >
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
