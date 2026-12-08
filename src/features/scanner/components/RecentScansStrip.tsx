import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import type { RecentScan } from '@/db/repositories/images';
import { relativeTime } from '@/lib/dates';
import { useTheme } from '@/theme';

/** Horizontal strip of recently scanned card images. */
export function RecentScansStrip({ scans }: { scans: RecentScan[] }) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={{ marginHorizontal: -theme.spacing.xl }}
    >
      <View style={{ width: theme.spacing.xl - 12 }} />
      {scans.map((s) => (
        <ScalePressable
          key={s.imageId}
          onPress={() => router.push({ pathname: '/contact/[id]', params: { id: s.contactId } })}
          accessibilityRole="button"
          accessibilityLabel={`${s.name || s.company || 'Contact'}, scanned ${relativeTime(s.createdAt)}`}
          style={styles.item}
        >
          <Image
            source={{ uri: s.localUri }}
            style={[styles.thumb, { borderRadius: theme.radii.md, backgroundColor: theme.colors.surfaceMuted }]}
            contentFit="cover"
            transition={120}
          />
          <Text variant="footnote" weight="semibold" numberOfLines={1}>
            {s.name || s.company || 'Unnamed'}
          </Text>
          <Text variant="caption" color="textTertiary" numberOfLines={1}>
            {relativeTime(s.createdAt)}
          </Text>
        </ScalePressable>
      ))}
      <View style={{ width: theme.spacing.xl - 12 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 12 },
  item: { width: 150, gap: 4 },
  thumb: { width: 150, height: 90 },
});
