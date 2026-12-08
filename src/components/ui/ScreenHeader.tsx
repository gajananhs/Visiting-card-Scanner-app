import { router } from 'expo-router';
import { ChevronLeft, X } from 'lucide-react-native';
import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { IconButton } from './IconButton';
import { Text } from './Text';

export function goBack(fallback: string = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}

export interface ScreenHeaderProps {
  title?: string;
  subtitle?: string;
  /** `large` = tab-root style title; `inline` = pushed screen with back button. */
  variant?: 'large' | 'inline';
  back?: 'back' | 'close' | false;
  onBack?: () => void;
  right?: ReactNode;
  left?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function ScreenHeader({
  title,
  subtitle,
  variant = 'inline',
  back = variant === 'inline' ? 'back' : false,
  onBack,
  right,
  left,
  style,
}: ScreenHeaderProps) {
  const theme = useTheme();
  const handleBack = onBack ?? (() => goBack());

  if (variant === 'large') {
    return (
      <View style={[styles.large, { paddingHorizontal: theme.spacing.xl }, style]}>
        <View style={styles.flex}>
          {subtitle ? (
            <Text variant="footnote" color="textSecondary" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
          {title ? (
            <Text variant="title1" accessibilityRole="header" numberOfLines={1}>
              {title}
            </Text>
          ) : null}
        </View>
        {right ? <View style={styles.actions}>{right}</View> : null}
      </View>
    );
  }

  return (
    <View style={[styles.inline, { paddingHorizontal: theme.spacing.md }, style]}>
      <View style={styles.side}>
        {left ??
          (back ? (
            <IconButton
              icon={back === 'close' ? X : ChevronLeft}
              accessibilityLabel={back === 'close' ? 'Close' : 'Go back'}
              onPress={handleBack}
              variant="filled"
              size={38}
            />
          ) : null)}
      </View>
      <View style={styles.center}>
        {title ? (
          <Text variant="bodyStrong" weight="semibold" numberOfLines={1} accessibilityRole="header" align="center">
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text variant="caption" color="textTertiary" numberOfLines={1} align="center">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  large: { flexDirection: 'row', alignItems: 'flex-end', paddingTop: 8, paddingBottom: 12, gap: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', height: 54 },
  side: { minWidth: 88, flexDirection: 'row', alignItems: 'center', gap: 4 },
  sideRight: { justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center' },
});
