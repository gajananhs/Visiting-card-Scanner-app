import { CircleAlert, CircleCheck, Info } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useToastStore } from '@/stores/toastStore';
import { useTheme } from '@/theme';

import { Text } from './Text';

/** Top-anchored toast; mounted once at the root. */
export function ToastHost() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToastStore((s) => s.current);
  const dismiss = useToastStore((s) => s.dismiss);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => dismiss(toast.id), toast.durationMs);
    return () => clearTimeout(t);
  }, [toast, dismiss]);

  if (!toast) return null;

  const Icon = toast.tone === 'success' ? CircleCheck : toast.tone === 'error' ? CircleAlert : toast.tone === 'info' ? Info : null;
  const iconColor =
    toast.tone === 'success' ? '#4ADE80' : toast.tone === 'error' ? '#F87068' : toast.tone === 'info' ? '#7EA6FF' : '#fff';

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 8 }]}>
      <Animated.View
        key={toast.id}
        entering={FadeInUp.springify().damping(18)}
        exiting={FadeOutUp.duration(160)}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[styles.toast, { backgroundColor: theme.dark ? '#26272C' : '#14161A' }, theme.shadows.lg]}
      >
        {Icon ? <Icon size={18} color={iconColor} strokeWidth={2.2} /> : null}
        <Text variant="footnote" weight="medium" style={styles.message} numberOfLines={3}>
          {toast.message}
        </Text>
        {toast.actionLabel && toast.onAction ? (
          <Pressable
            onPress={() => {
              toast.onAction?.();
              dismiss(toast.id);
            }}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text variant="footnote" weight="semibold" style={{ color: '#34C3A2' }}>
              {toast.actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    maxWidth: '92%',
  },
  message: { color: '#fff', flexShrink: 1 },
});
