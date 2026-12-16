import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Avatar } from '@/components/ui';
import { fileExists } from '@/services/files';
import { useTheme } from '@/theme';

import { cardImageUrl } from './api';
import type { SharedContact } from './types';

/** Signed URLs are valid for an hour; reuse them for 50 minutes. */
const urlCache = new Map<string, { url: string; at: number }>();
const TTL = 50 * 60 * 1000;

export function useSharedCardImage(contact: Pick<SharedContact, 'cardImageLocalUri' | 'cardImagePath'>): string | null {
  const local = contact.cardImageLocalUri && fileExists(contact.cardImageLocalUri) ? contact.cardImageLocalUri : null;
  const path = contact.cardImagePath;
  const [fetched, setFetched] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (local || !path) return;
    const hit = urlCache.get(path);
    if (hit && Date.now() - hit.at < TTL) return;
    let alive = true;
    void cardImageUrl(path)
      .then((u) => {
        if (u) urlCache.set(path, { url: u, at: Date.now() });
        if (alive) setFetched({ path, url: u });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [local, path]);

  if (local) return local;
  if (!path) return null;
  if (fetched?.path === path && fetched.url) return fetched.url;
  return urlCache.get(path)?.url ?? null;
}

/** Card photo (or initials) for a shared contact. */
export function SharedCardThumb({
  contact,
  size = 48,
  style,
}: {
  contact: SharedContact;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const uri = useSharedCardImage(contact);
  if (!uri) return <Avatar name={contact.fullName || contact.company || '?'} size={size} square style={style} />;
  return (
    <View style={[{ width: size * 1.4, height: size, borderRadius: theme.radii.sm, overflow: 'hidden' }, styles.bg, style]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="Business card photo" />
    </View>
  );
}

const styles = StyleSheet.create({ bg: { backgroundColor: '#E6E5E0' } });
