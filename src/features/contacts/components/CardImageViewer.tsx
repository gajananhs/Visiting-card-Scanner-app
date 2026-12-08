import { Image } from 'expo-image';
import { X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { FlatList, Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, Text } from '@/components/ui';
import type { ContactCardImage } from '@/types/models';

export interface CardImageViewerProps {
  images: ContactCardImage[];
  initialIndex: number;
  visible: boolean;
  onClose: () => void;
}

/** Full-screen, swipeable viewer for the original card scans. Re-mount (via `key`) to change the start image. */
export function CardImageViewer({ images, initialIndex, visible, onClose }: CardImageViewerProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(initialIndex);
  const listRef = useRef<FlatList<ContactCardImage>>(null);

  const current = images[index];

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.root}>
        <FlatList
          ref={listRef}
          data={images}
          horizontal
          pagingEnabled
          initialScrollIndex={Math.min(initialIndex, Math.max(images.length - 1, 0))}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(img) => img.id}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height, justifyContent: 'center' }}>
              <Image
                source={{ uri: item.localUri ?? undefined }}
                style={{ width, height: height * 0.8 }}
                contentFit="contain"
                accessibilityLabel={`${item.side === 'front' ? 'Front' : 'Back'} of the business card`}
              />
            </View>
          )}
        />
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <View style={styles.pill}>
            <Text variant="footnote" weight="semibold" style={styles.pillText}>
              {current ? (current.side === 'front' ? 'Front' : 'Back') : ''}
              {images.length > 1 ? `  ·  ${index + 1} / ${images.length}` : ''}
            </Text>
          </View>
          <IconButton icon={X} accessibilityLabel="Close" onPress={onClose} variant="glass" iconColor="#fff" />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  pill: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { color: '#fff' },
});
