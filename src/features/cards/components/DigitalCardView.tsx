import { Image } from 'expo-image';
import { Globe, Mail, MapPin, MessageCircle, Phone, type LucideIcon } from 'lucide-react-native';
import { memo, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { fontFamily as inter } from '@/theme/tokens';
import type { CardFont } from '@/types/models';

import { legibleAccent, mix, readableOn, withAlpha } from '../colors';
import { cardDisplay, type CardDisplay, type CardLike, type ContactLineKind } from '../display';

export const CARD_RATIO = 1.75;

export interface DigitalCardViewProps {
  card: CardLike;
  width: number;
  /** Hide fields the owner has not made public (what recipients see). */
  publicOnly?: boolean;
  /** Show "Your name" style placeholders for empty fields (builder preview). */
  placeholders?: boolean;
  /** Thumbnails skip contact lines and shadows. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

const LINE_ICONS: Record<ContactLineKind, LucideIcon> = {
  phone: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  website: Globe,
  address: MapPin,
};

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

function font(kind: CardFont, weight: Weight): TextStyle {
  if (kind === 'sans') return { fontFamily: inter[weight] };
  const numeric = { regular: '400', medium: '500', semibold: '600', bold: '700' } as const;
  const family =
    kind === 'serif'
      ? Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' })
      : Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
  return { fontFamily: family, fontWeight: numeric[weight] };
}

interface Palette {
  bg: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  accentText: string;
}

function surfacePalette(bg: string, accent: string): Palette {
  const darkBg = readableOn(bg) === '#FFFFFF';
  return {
    bg,
    text: darkBg ? '#F4F4F1' : '#14161A',
    muted: darkBg ? '#A9AEB8' : '#5C616B',
    faint: darkBg ? 'rgba(255,255,255,0.12)' : 'rgba(20,22,26,0.08)',
    accent: legibleAccent(accent, bg),
    accentText: readableOn(accent),
  };
}

interface TemplateProps {
  d: CardDisplay;
  k: number;
  w: number;
  h: number;
  accent: string;
  dark: boolean;
  center: boolean;
  fontKind: CardFont;
  compact: boolean;
}

function T({
  children,
  style,
  lines = 1,
}: {
  children: ReactNode;
  style: StyleProp<TextStyle>;
  lines?: number;
}) {
  return (
    <Text style={style} numberOfLines={lines} allowFontScaling={false} ellipsizeMode="tail">
      {children}
    </Text>
  );
}

function Lines({
  d,
  k,
  p,
  fontKind,
  max,
  center,
  right,
  iconColor,
}: {
  d: CardDisplay;
  k: number;
  p: Palette;
  fontKind: CardFont;
  max: number;
  center?: boolean;
  right?: boolean;
  iconColor?: string;
}) {
  const items = d.lines.slice(0, max);
  return (
    <View style={{ gap: 4 * k, alignItems: center ? 'center' : right ? 'flex-end' : 'flex-start' }}>
      {items.map((l) => {
        const Icon = LINE_ICONS[l.kind];
        return (
          <View key={l.kind} style={[styles.line, { gap: 5 * k, flexDirection: right ? 'row-reverse' : 'row' }]}>
            <Icon size={9.5 * k} color={iconColor ?? p.accent} strokeWidth={2.2} />
            <T style={[font(fontKind, 'regular'), { fontSize: 9.6 * k, color: p.text, maxWidth: 220 * k }]}>{l.text}</T>
          </View>
        );
      })}
    </View>
  );
}

function Logo({ uri, size, style }: { uri: string; size: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ height: size, width: size * 2.4, alignItems: 'flex-end', justifyContent: 'center' }, style]}>
      <Image source={{ uri }} style={{ height: size, width: size * 2.4 }} contentFit="contain" contentPosition="right" />
    </View>
  );
}

function Avatar({
  d,
  size,
  bg,
  fg,
  ring,
  fontKind,
}: {
  d: CardDisplay;
  size: number;
  bg: string;
  fg: string;
  ring?: { color: string; width: number };
  fontKind: CardFont;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring?.width ?? 0,
        borderColor: ring?.color,
      }}
    >
      {d.photoUri ? (
        <Image source={{ uri: d.photoUri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <T style={[font(fontKind, 'semibold'), { color: fg, fontSize: size * 0.36, letterSpacing: 0.5 }]}>{d.initials}</T>
      )}
    </View>
  );
}

/* ----------------------------------------------------------------------- */

function Minimal({ d, k, accent, dark, center, fontKind, compact }: TemplateProps) {
  const p = surfacePalette(dark ? '#141518' : '#FFFFFF', accent);
  return (
    <View style={[styles.fill, { backgroundColor: p.bg, padding: 20 * k, justifyContent: 'space-between' }]}>
      <View style={[styles.rowBetween, center && styles.centerCol]}>
        <View style={{ width: 24 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: p.accent }} />
        {d.logoUri && !center ? <Logo uri={d.logoUri} size={22 * k} /> : null}
      </View>
      <View style={{ alignItems: center ? 'center' : 'flex-start', gap: 2 * k }}>
        {d.logoUri && center ? <Logo uri={d.logoUri} size={18 * k} style={{ alignItems: 'center', marginBottom: 6 * k }} /> : null}
        <T style={[font(fontKind, 'semibold'), { fontSize: 20 * k, color: p.text, letterSpacing: -0.4 * k }]}>{d.name}</T>
        {d.designation ? <T style={[font(fontKind, 'regular'), { fontSize: 11 * k, color: p.muted }]}>{d.designation}</T> : null}
        {d.company ? (
          <T style={[font(fontKind, 'medium'), { fontSize: 11 * k, color: p.accent, marginTop: 1 * k }]}>{d.company}</T>
        ) : null}
      </View>
      {compact ? <View /> : <Lines d={d} k={k} p={p} fontKind={fontKind} max={3} center={center} />}
    </View>
  );
}

function Executive({ d, k, w, h, accent, dark, center, fontKind, compact }: TemplateProps) {
  const p = surfacePalette(dark ? '#0B0C0E' : '#1B1E24', accent);
  const gold = legibleAccent(accent, p.bg);
  return (
    <View style={[styles.fill, { backgroundColor: p.bg }]}>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="exec" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.07} />
            <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#exec)" />
      </Svg>
      <View style={{ position: 'absolute', left: 0, top: 22 * k, bottom: 22 * k, width: 3 * k, backgroundColor: gold }} />
      <View style={[styles.fill, { padding: 22 * k, paddingLeft: 26 * k, justifyContent: 'space-between' }]}>
        <View style={[styles.rowBetween, center && styles.centerCol]}>
          <T style={[font(fontKind, 'semibold'), { fontSize: 9 * k, letterSpacing: 2 * k, color: gold, textTransform: 'uppercase', flex: center ? undefined : 1 }]}>
            {d.company}
          </T>
          {d.logoUri && !center ? <Logo uri={d.logoUri} size={20 * k} /> : null}
        </View>
        <View style={center ? styles.centerCol : [styles.rowBetween, { alignItems: 'flex-end', gap: 12 * k }]}>
          <View style={{ flexShrink: 1, alignItems: center ? 'center' : 'flex-start', gap: 3 * k }}>
            <T style={[font(fontKind, 'semibold'), { fontSize: 21 * k, color: p.text, letterSpacing: -0.3 * k }]}>{d.name}</T>
            {d.designation ? <T style={[font(fontKind, 'regular'), { fontSize: 10.5 * k, color: p.muted }]}>{d.designation}</T> : null}
          </View>
          {compact ? null : (
            <View style={center ? { marginTop: 10 * k } : undefined}>
              <Lines d={d} k={k} p={p} fontKind={fontKind} max={3} center={center} right={!center} iconColor={gold} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function Split({ d, k, h, accent, dark, center, fontKind, compact }: TemplateProps) {
  const p = surfacePalette(dark ? '#141518' : '#FFFFFF', accent);
  const panelText = readableOn(accent);
  return (
    <View style={[styles.fill, styles.row, { backgroundColor: p.bg }]}>
      <View style={{ width: '37%', height: h, backgroundColor: accent, alignItems: 'center', justifyContent: 'center', gap: 10 * k }}>
        <Avatar
          d={d}
          size={66 * k}
          bg={mix(accent, panelText, 0.16)}
          fg={panelText}
          ring={{ color: withAlpha(panelText === '#FFFFFF' ? '#FFFFFF' : '#14161A', 0.25), width: 2 * k }}
          fontKind={fontKind}
        />
        {d.logoUri ? (
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 6 * k, paddingHorizontal: 6 * k, paddingVertical: 3 * k }}>
            <Image source={{ uri: d.logoUri }} style={{ width: 54 * k, height: 16 * k }} contentFit="contain" />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, padding: 16 * k, justifyContent: 'center', gap: 10 * k, alignItems: center ? 'center' : 'flex-start' }}>
        <View style={{ gap: 2 * k, alignItems: center ? 'center' : 'flex-start' }}>
          <T style={[font(fontKind, 'semibold'), { fontSize: 17 * k, color: p.text, letterSpacing: -0.3 * k }]}>{d.name}</T>
          {d.designation ? <T style={[font(fontKind, 'regular'), { fontSize: 10.5 * k, color: p.muted }]}>{d.designation}</T> : null}
          {d.company ? <T style={[font(fontKind, 'medium'), { fontSize: 10.5 * k, color: p.accent }]}>{d.company}</T> : null}
        </View>
        {compact ? null : (
          <>
            <View style={{ height: StyleSheet.hairlineWidth * 2, width: 28 * k, backgroundColor: p.faint }} />
            <Lines d={d} k={k} p={p} fontKind={fontKind} max={4} center={center} />
          </>
        )}
      </View>
    </View>
  );
}

function Studio({ d, k, w, h, accent, dark, center, fontKind, compact }: TemplateProps) {
  const p = surfacePalette(dark ? '#141518' : '#FFFFFF', accent);
  const bandH = h * 0.42;
  const avatar = 58 * k;
  const bandText = readableOn(accent);
  const left = center ? (w - avatar) / 2 : 18 * k;
  return (
    <View style={[styles.fill, { backgroundColor: p.bg }]}>
      <View style={{ height: bandH, backgroundColor: accent, overflow: 'hidden' }}>
        <Svg width={w} height={bandH} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="studio" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={bandText} stopOpacity={0} />
              <Stop offset="1" stopColor={bandText} stopOpacity={0.14} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={w} height={bandH} fill="url(#studio)" />
        </Svg>
        <Text
          allowFontScaling={false}
          style={[
            font(fontKind, 'bold'),
            { position: 'absolute', right: -6 * k, top: -18 * k, fontSize: 96 * k, color: withAlpha(bandText, 0.13), letterSpacing: -4 * k },
          ]}
        >
          {d.initials}
        </Text>
        {d.logoUri ? (
          <View style={{ position: 'absolute', right: 14 * k, bottom: 10 * k }}>
            <Image source={{ uri: d.logoUri }} style={{ width: 56 * k, height: 18 * k }} contentFit="contain" contentPosition="right" />
          </View>
        ) : null}
      </View>
      <View style={{ position: 'absolute', left, top: bandH - avatar / 2 }}>
        <Avatar d={d} size={avatar} bg={p.bg} fg={p.accent} ring={{ color: p.bg, width: 3 * k }} fontKind={fontKind} />
      </View>
      <View
        style={{
          flex: 1,
          paddingHorizontal: 18 * k,
          paddingBottom: 14 * k,
          paddingTop: center ? avatar / 2 + 6 * k : 8 * k,
          paddingLeft: center ? 18 * k : 18 * k + avatar + 12 * k,
          justifyContent: 'space-between',
          alignItems: center ? 'center' : 'flex-start',
        }}
      >
        <View style={{ gap: 1 * k, alignItems: center ? 'center' : 'flex-start' }}>
          <T style={[font(fontKind, 'semibold'), { fontSize: 16 * k, color: p.text, letterSpacing: -0.3 * k }]}>{d.name}</T>
          {d.designation || d.company ? (
            <T style={[font(fontKind, 'regular'), { fontSize: 10 * k, color: p.muted }]}>
              {[d.designation, d.company].filter(Boolean).join(' · ')}
            </T>
          ) : null}
        </View>
      </View>
      {compact || center ? null : (
        <View style={{ position: 'absolute', left: 18 * k, right: 18 * k, bottom: 14 * k }}>
          <View style={[styles.row, { flexWrap: 'wrap', columnGap: 12 * k, rowGap: 4 * k }]}>
            {d.lines.slice(0, 3).map((l) => {
              const Icon = LINE_ICONS[l.kind];
              return (
                <View key={l.kind} style={[styles.line, { gap: 4 * k }]}>
                  <Icon size={9 * k} color={p.accent} strokeWidth={2.2} />
                  <T style={[font(fontKind, 'regular'), { fontSize: 9.2 * k, color: p.text, maxWidth: 150 * k }]}>{l.text}</T>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

function Classic({ d, k, accent, dark, fontKind, compact }: TemplateProps) {
  const p = surfacePalette(dark ? '#17181B' : '#FBF8F2', accent);
  const contact = d.lines.filter((l) => l.kind !== 'address').slice(0, 3);
  const address = d.lines.find((l) => l.kind === 'address');
  return (
    <View style={[styles.fill, styles.centerCol, { backgroundColor: p.bg, padding: 18 * k, justifyContent: 'center', gap: 7 * k }]}>
      <View style={{ position: 'absolute', top: 8 * k, left: 8 * k, right: 8 * k, bottom: 8 * k, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: withAlpha(p.accent, 0.35), borderRadius: 6 * k }} />
      {d.logoUri ? (
        <Image source={{ uri: d.logoUri }} style={{ width: 90 * k, height: 26 * k }} contentFit="contain" />
      ) : (
        <View style={{ width: 30 * k, height: 30 * k, borderRadius: 15 * k, borderWidth: 1.5 * k, borderColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T style={[font(fontKind, 'semibold'), { color: p.accent, fontSize: 11 * k, letterSpacing: 0.6 * k }]}>{d.initials}</T>
        </View>
      )}
      <View style={styles.centerCol}>
        <T style={[font(fontKind, 'semibold'), { fontSize: 18 * k, color: p.text, letterSpacing: -0.2 * k, textAlign: 'center' }]}>{d.name}</T>
        {d.designation || d.company ? (
          <T style={[font(fontKind, 'medium'), { fontSize: 8.6 * k, color: p.muted, letterSpacing: 1.6 * k, textTransform: 'uppercase', marginTop: 3 * k, textAlign: 'center' }]}>
            {[d.designation, d.company].filter(Boolean).join('  ·  ')}
          </T>
        ) : null}
      </View>
      <View style={{ width: 26 * k, height: 1.5 * k, backgroundColor: p.accent }} />
      {compact ? null : (
        <View style={styles.centerCol}>
          <T style={[font(fontKind, 'regular'), { fontSize: 9.4 * k, color: p.text, textAlign: 'center' }]} lines={2}>
            {contact.map((l) => l.text).join('   ·   ')}
          </T>
          {address ? (
            <T style={[font(fontKind, 'regular'), { fontSize: 8.6 * k, color: p.muted, textAlign: 'center', marginTop: 3 * k }]}>{address.text}</T>
          ) : null}
        </View>
      )}
    </View>
  );
}

const TEMPLATE_VIEWS = { minimal: Minimal, executive: Executive, split: Split, studio: Studio, classic: Classic } as const;

/**
 * Renders a digital business card in one of five templates at any width
 * (credit-card proportions). Everything scales from a 340-pt design grid.
 */
export const DigitalCardView = memo(function DigitalCardView({
  card,
  width,
  publicOnly,
  placeholders,
  compact = false,
  style,
}: DigitalCardViewProps) {
  const d = cardDisplay(card, { publicOnly, placeholders });
  const h = width / CARD_RATIO;
  const k = width / 340;
  const View_ = TEMPLATE_VIEWS[card.theme.templateId] ?? Minimal;
  const label = [d.name, d.designation, d.company, ...d.lines.map((l) => l.text)].filter(Boolean).join(', ');
  return (
    <View
      style={[
        { width, height: h, borderRadius: 14 * k },
        !compact && styles.shadow,
        style,
      ]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Business card: ${label || 'empty'}`}
    >
      <View style={[styles.clip, { borderRadius: 14 * k }]}>
        <View_
          d={d}
          k={k}
          w={width}
          h={h}
          accent={card.theme.accentColor}
          dark={card.theme.dark}
          center={card.theme.align === 'center'}
          fontKind={card.theme.font}
          compact={compact}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  centerCol: { alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center' },
  clip: { flex: 1, overflow: 'hidden' },
  shadow: Platform.select<ViewStyle>({
    ios: { shadowColor: '#101114', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.16, shadowRadius: 22 },
    default: { elevation: 8, shadowColor: '#101114' },
  }),
});
