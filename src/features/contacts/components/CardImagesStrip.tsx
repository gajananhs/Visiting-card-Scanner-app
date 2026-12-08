import { Image } from 'expo-image';
import { ImageOff } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { fileExists } from '@/services/files';
import { useTheme } from '@/theme';
import type { ContactCardImage } from '@/types/models';

import { CardImageViewer } from './CardImageViewer';

/** Thumbnails of the scanned card (front / back); tap to view full screen. */
export function CardImagesStrip({ images }: { images: ContactCardImage[] }) {
  const theme = useTheme();
  const [viewer, setViewer] = useState<number | null>(null);
  const available = images.filter((i) => fileExists(i.localUri));
  const pending = images.length - available.length;
  if (!images.length) return null;

  return (
    <View style={styles.root}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {available.map((img, i) => {
          const aspect = img.width && img.height ? img.width / img.height : 1.7;
          return (
            <ScalePressable
              key={img.id}
              onPress={() => setViewer(i)}
              scaleTo={0.97}
              accessibilityRole="imagebutton"
              accessibilityLabel={`View ${img.side} of business card`}
              style={[
                styles.thumb,
                theme.shadows.sm,
                { width: Math.min(240, 132 * aspect), borderRadius: theme.radii.md, backgroundColor: theme.colors.surfaceMuted },
              ]}
            >
              <Image source={{ uri: img.localUri ?? undefined }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
              <View style={styles.label}>
                <Text variant="caption" weight="semibold" style={styles.labelText}>
                  {img.side === 'front' ? 'Front' : 'Back'}
                </Text>
              </View>
            </ScalePressable>
          );
        })}
        {pending > 0 ? (
          <View
            style={[
              styles.thumb,
              styles.pending,
              { width: 132 * 1.6, borderRadius: theme.radii.md, borderColor: theme.colors.border },
            ]}
          >
            <ImageOff size={20} color={theme.colors.textTertiary} />
            <Text variant="caption" color="textTertiary" align="center">
              {pending === 1 ? 'Card image' : `${pending} images`} will download when synced
            </Text>
          </View>
        ) : null}
      </ScrollView>
      <CardImageViewer key={viewer ?? -1} images={available} initialIndex={viewer ?? 0} visible={viewer !== null} onClose={() => setViewer(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginHorizontal: -20 },
  row: { gap: 12, paddingHorizontal: 20, paddingVertical: 4 },
  thumb: { height: 132, overflow: 'hidden' },
  label: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(11,12,14,0.6)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  labelText: { color: '#fff' },
  pending: {
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 16,
  },
});
