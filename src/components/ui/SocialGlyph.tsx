import { AtSign, Globe, Link as LinkIcon, MessageCircle, Send } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import type { SocialKind } from '@/types/models';

import { Text } from './Text';

const brand: Record<SocialKind, { bg: string; label?: string }> = {
  linkedin: { bg: '#0A66C2', label: 'in' },
  twitter: { bg: '#14161A', label: 'X' },
  instagram: { bg: '#C13584', label: 'IG' },
  facebook: { bg: '#1877F2', label: 'f' },
  youtube: { bg: '#E62117', label: 'YT' },
  github: { bg: '#24292F', label: 'GH' },
  whatsapp: { bg: '#25D366' },
  telegram: { bg: '#229ED9' },
  other: { bg: '#5C616B' },
};

/**
 * Compact monogram for a social network. Uses neutral monograms rather than
 * trademarked logos.
 */
export function SocialGlyph({ kind, size = 32 }: { kind: SocialKind | 'website' | 'email'; size?: number }) {
  if (kind === 'website' || kind === 'email') {
    const Icon = kind === 'website' ? Globe : AtSign;
    return (
      <View style={[styles.base, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#5C616B' }]}>
        <Icon size={size * 0.5} color="#fff" strokeWidth={2} />
      </View>
    );
  }
  const b = brand[kind];
  const Icon = kind === 'whatsapp' ? MessageCircle : kind === 'telegram' ? Send : kind === 'other' ? LinkIcon : null;
  return (
    <View style={[styles.base, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: b.bg }]}>
      {Icon ? (
        <Icon size={size * 0.5} color="#fff" strokeWidth={2.2} />
      ) : (
        <Text weight="bold" style={{ color: '#fff', fontSize: size * 0.4, lineHeight: size * 0.5 }}>
          {b.label}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
});
