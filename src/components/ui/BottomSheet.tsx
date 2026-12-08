import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { Text } from './Text';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
}

/** Lightweight animated bottom sheet built on the native Modal. */
export function BottomSheet({ visible, onClose, title, subtitle, children }: BottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Stay mounted while the close animation runs.
  const [closing, setClosing] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setClosing(!visible);
  }
  const mounted = visible || closing;
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      progress.set(withSpring(1, { damping: 22, stiffness: 260 }));
      return undefined;
    }
    if (!closing) return undefined;
    progress.set(withTiming(0, { duration: 180, easing: Easing.in(Easing.quad) }));
    const t = setTimeout(() => setClosing(false), 190);
    return () => clearTimeout(t);
  }, [visible, closing, progress]);

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.value) * 420 }] }));

  if (!mounted) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay }, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss" />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderTopLeftRadius: theme.radii.xxl,
              borderTopRightRadius: theme.radii.xxl,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
            sheet,
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: theme.colors.borderStrong }]} />
          {title ? (
            <View style={styles.header}>
              <Text variant="title3" accessibilityRole="header">
                {title}
              </Text>
              {subtitle ? (
                <Text variant="footnote" color="textSecondary">
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: { paddingHorizontal: 20, paddingTop: 8, maxHeight: '88%' },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginBottom: 14 },
  header: { gap: 4, marginBottom: 16 },
});
