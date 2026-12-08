import { Image } from 'expo-image';
import { Plus, RefreshCcw, RotateCw } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import type { ScanPage } from '@/stores/scanStore';
import { useTheme } from '@/theme';

export interface ScanImagesProps {
  pages: ScanPage[];
  onRotate: (page: ScanPage) => void;
  onRetake: (page: ScanPage) => void;
  onAddBack?: () => void;
  disabled?: boolean;
}

/** Swipeable preview of the captured sides with rotate / retake actions. */
export function ScanImages({ pages, onRotate, onRetake, onAddBack, disabled }: ScanImagesProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const pageWidth = width - theme.spacing.xl * 2;

  if (!pages.length) return null;
  const current = pages[Math.min(index, pages.length - 1)];
  const aspect = current.width && current.height ? current.width / current.height : 1.7;
  const height = Math.min(pageWidth / Math.max(aspect, 0.6), 320);

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / pageWidth))}
        style={{ width: pageWidth }}
      >
        {pages.map((p) => (
          <View key={p.id} style={{ width: pageWidth, height }}>
            <Image
              source={{ uri: p.uri }}
              style={[styles.image, { borderRadius: theme.radii.lg, backgroundColor: theme.colors.surfaceMuted }]}
              contentFit="contain"
              transition={150}
              accessibilityLabel={`${p.side === 'front' ? 'Front' : 'Back'} of the scanned card`}
            />
            <View style={[styles.sideTag, { backgroundColor: 'rgba(20,22,26,0.72)' }]}>
              <Text variant="caption" weight="semibold" style={styles.white}>
                {p.side === 'front' ? 'Front' : 'Back'}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.toolbar}>
        {pages.length > 1 ? (
          <View style={styles.dots}>
            {pages.map((p, i) => (
              <View
                key={p.id}
                style={[styles.dot, { backgroundColor: i === index ? theme.colors.text : theme.colors.borderStrong }]}
              />
            ))}
          </View>
        ) : (
          <View />
        )}
        <View style={styles.actions}>
          <Tool icon={RotateCw} label="Rotate" onPress={() => onRotate(current)} disabled={disabled} />
          <Tool icon={RefreshCcw} label="Retake" onPress={() => onRetake(current)} disabled={disabled} />
          {onAddBack ? <Tool icon={Plus} label="Back side" onPress={onAddBack} disabled={disabled} /> : null}
        </View>
      </View>
    </View>
  );
}

function Tool({
  icon: Icon,
  label,
  onPress,
  disabled,
}: {
  icon: typeof RotateCw;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      disabled={disabled}
      haptic="tap"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.tool,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Icon size={15} color={theme.colors.text} strokeWidth={2.1} />
      <Text variant="footnote" weight="medium">
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  image: { width: '100%', height: '100%' },
  white: { color: '#fff' },
  sideTag: { position: 'absolute', left: 10, top: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  actions: { flexDirection: 'row', gap: 8 },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
