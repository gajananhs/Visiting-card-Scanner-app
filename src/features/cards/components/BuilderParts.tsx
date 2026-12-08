import { Image } from 'expo-image';
import { Check, Eye, EyeOff, ImagePlus, Trash2 } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { cardAccentPalette } from '@/theme/colors';
import { useTheme } from '@/theme';
import type { CardTemplateId, CardTheme } from '@/types/models';

import { readableOn } from '../colors';
import type { CardLike } from '../display';
import { TEMPLATES } from '../model';
import { DigitalCardView } from './DigitalCardView';

/** Compact public / hidden switch shown next to each card field. */
export function VisibilityPill({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const theme = useTheme();
  const Icon = value ? Eye : EyeOff;
  return (
    <ScalePressable
      onPress={() => onChange(!value)}
      haptic="selection"
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={`${label} visible on your public card`}
      style={[
        styles.pill,
        {
          backgroundColor: value ? theme.colors.accentSoft : theme.colors.surfaceMuted,
          borderColor: value ? 'transparent' : theme.colors.border,
        },
      ]}
    >
      <Icon size={12} color={value ? theme.colors.accent : theme.colors.textTertiary} strokeWidth={2.4} />
      <Text variant="caption" weight="semibold" style={{ color: value ? theme.colors.accent : theme.colors.textTertiary }}>
        {value ? 'Public' : 'Hidden'}
      </Text>
    </ScalePressable>
  );
}

export function TemplatePicker({
  card,
  value,
  onChange,
}: {
  card: CardLike;
  value: CardTemplateId;
  onChange: (id: CardTemplateId) => void;
}) {
  const theme = useTheme();
  const w = 148;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templates}>
      {TEMPLATES.map((t) => {
        const selected = t.id === value;
        return (
          <ScalePressable
            key={t.id}
            onPress={() => onChange(t.id)}
            haptic="selection"
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${t.name} template. ${t.description}`}
            style={styles.templateItem}
          >
            <View
              style={[
                styles.templateFrame,
                { borderColor: selected ? theme.colors.accent : 'transparent', borderRadius: 14 },
              ]}
            >
              <DigitalCardView card={{ ...card, theme: { ...card.theme, templateId: t.id } }} width={w} compact placeholders />
            </View>
            <Text variant="footnote" weight={selected ? 'semibold' : 'medium'} color={selected ? 'text' : 'textSecondary'}>
              {t.name}
            </Text>
          </ScalePressable>
        );
      })}
    </ScrollView>
  );
}

export function AccentPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const theme = useTheme();
  const colors: string[] = [...cardAccentPalette];
  if (!colors.includes(value.toUpperCase()) && !colors.includes(value)) colors.unshift(value);
  return (
    <View style={styles.swatches} accessibilityRole="radiogroup">
      {colors.map((c) => {
        const selected = c.toLowerCase() === value.toLowerCase();
        return (
          <ScalePressable
            key={c}
            onPress={() => onChange(c)}
            haptic="selection"
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`Accent colour ${c}`}
            style={[
              styles.swatchRing,
              { borderColor: selected ? theme.colors.text : 'transparent' },
            ]}
          >
            <View style={[styles.swatch, { backgroundColor: c }]}>
              {selected ? <Check size={16} color={readableOn(c)} strokeWidth={3} /> : null}
            </View>
          </ScalePressable>
        );
      })}
    </View>
  );
}

export function ImageTile({
  label,
  uri,
  round,
  onPick,
  onRemove,
}: {
  label: string;
  uri: string | null;
  round?: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.tileWrap}>
      <ScalePressable
        onPress={onPick}
        accessibilityRole="button"
        accessibilityLabel={uri ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
        style={[
          styles.tile,
          {
            borderRadius: round ? 40 : theme.radii.lg,
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
            width: round ? 80 : 120,
          },
        ]}
      >
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit={round ? 'cover' : 'contain'} transition={120} />
        ) : (
          <ImagePlus size={22} color={theme.colors.textTertiary} />
        )}
      </ScalePressable>
      <View style={styles.tileFoot}>
        <Text variant="footnote" weight="medium">
          {label}
        </Text>
        {uri ? (
          <ScalePressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${label.toLowerCase()}`}>
            <Trash2 size={15} color={theme.colors.danger} />
          </ScalePressable>
        ) : null}
      </View>
    </View>
  );
}

export const FONT_OPTIONS: { label: string; value: CardTheme['font'] }[] = [
  { label: 'Sans', value: 'sans' },
  { label: 'Serif', value: 'serif' },
  { label: 'Mono', value: 'mono' },
];

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 24,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  templates: { gap: 12, paddingVertical: 4, paddingHorizontal: 2 },
  templateItem: { alignItems: 'center', gap: 6 },
  templateFrame: { borderWidth: 2, padding: 2 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatchRing: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  tileWrap: { gap: 8 },
  tile: { height: 80, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  tileFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
