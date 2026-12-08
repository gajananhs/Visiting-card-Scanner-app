import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme';

/** Section heading with optional inline actions, used on the contact profile. */
export function ProfileSection({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: { label: string; onPress: () => void }[];
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text variant="title3" accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.actions}>
          {actions?.map((a) => (
            <Pressable key={a.label} onPress={a.onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={a.label}>
              {({ pressed }) => (
                <Text variant="footnote" weight="semibold" style={{ color: theme.colors.accent, opacity: pressed ? 0.6 : 1 }}>
                  {a.label}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: 18 },
});
