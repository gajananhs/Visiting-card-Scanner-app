import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { CircleUserRound, House, IdCard, ScanLine, Users, type LucideIcon } from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';

import { ScalePressable, TAB_BAR_HEIGHT, Text } from '@/components/ui';
import { startScanSession } from '@/features/scanner/session';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

const ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  index: { icon: House, label: 'Home' },
  contacts: { icon: Users, label: 'Contacts' },
  scan: { icon: ScanLine, label: 'Scan' },
  card: { icon: IdCard, label: 'My Card' },
  profile: { icon: CircleUserRound, label: 'Profile' },
};

/**
 * Floating tab bar with a raised Scan button in the centre. Pressing Scan opens
 * the camera directly — scanning is the app's primary action.
 */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const bottom = Math.max(insets.bottom, 12);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: bottom }]}>
      <View
        style={[
          styles.bar,
          theme.shadows.lg,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.xl,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const meta = ICONS[route.name];
          if (!meta) return null;
          const focused = state.index === index;

          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (route.name === 'scan') {
              haptics.press();
              startScanSession();
              router.push('/scan/camera');
              return;
            }
            if (!focused && !event.defaultPrevented) {
              haptics.selection();
              navigateToTab(route.key);
            }
          };
          const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });

          if (route.name === 'scan') {
            return (
              <View key={route.key} style={styles.slot}>
                <ScalePressable
                  onPress={onPress}
                  onLongPress={() => router.push('/scan')}
                  haptic={false}
                  scaleTo={0.92}
                  accessibilityRole="button"
                  accessibilityLabel="Scan a business card"
                  accessibilityHint="Opens the camera. Long press for scan options."
                  style={[
                    styles.scanButton,
                    theme.shadows.md,
                    { backgroundColor: theme.colors.accent, borderColor: theme.colors.surfaceElevated },
                  ]}
                >
                  <ScanLine size={26} color={theme.colors.onAccent} strokeWidth={2.2} />
                </ScalePressable>
              </View>
            );
          }

          const Icon = meta.icon;
          const color = focused ? theme.colors.text : theme.colors.textTertiary;
          return (
            <ScalePressable
              key={route.key}
              onPress={onPress}
              onLongPress={onLongPress}
              haptic={false}
              scaleTo={0.94}
              style={styles.slot}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={meta.label}
            >
              <Icon size={22} color={color} strokeWidth={focused ? 2.3 : 1.9} />
              <Text
                variant="caption"
                weight={focused ? 'semibold' : 'medium'}
                style={{ color, marginTop: 3, fontSize: 11 }}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
              <View style={[styles.indicator, { backgroundColor: focused ? theme.colors.accent : 'transparent' }]} />
            </ScalePressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  bar: {
    height: TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: Platform.OS === 'ios' ? StyleSheet.hairlineWidth : 0,
    paddingHorizontal: 6,
  },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
  scanButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -26,
    borderWidth: 4,
  },
  indicator: { width: 4, height: 4, borderRadius: 2, marginTop: 3 },
});
