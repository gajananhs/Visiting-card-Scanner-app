import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { uuid } from '@/lib/ids';
import { persistFile } from '@/services/files';

export type CardImageKind = 'photo' | 'logo';

/**
 * Picks a profile photo (square crop, JPEG) or logo (PNG keeps transparency)
 * from the library, downsizes it to ≤ 800 px and stores it in app storage.
 * Uses the system photo picker, so no library permission prompt is needed.
 */
export async function pickCardImage(kind: CardImageKind): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: kind === 'photo',
    aspect: kind === 'photo' ? [1, 1] : undefined,
    quality: 0.92,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  const ctx = ImageManipulator.manipulate(asset.uri);
  const long = Math.max(asset.width, asset.height);
  if (long > 800) {
    ctx.resize(asset.width >= asset.height ? { width: 800 } : { height: 800 });
  }
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync(
    kind === 'photo' ? { format: SaveFormat.JPEG, compress: 0.86 } : { format: SaveFormat.PNG },
  );
  return persistFile(saved.uri, 'assets', `${kind}-${uuid()}`, kind === 'photo' ? 'jpg' : 'png');
}
