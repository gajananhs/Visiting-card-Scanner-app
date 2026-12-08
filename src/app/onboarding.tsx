import { router } from 'expo-router';
import { BellRing, QrCode, ScanLine, ShieldCheck, type LucideIcon } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions, type ListViewToken } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text, TextField } from '@/components/ui';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme';

interface Slide {
  key: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  body: string;
}

const SLIDES: Slide[] = [
  {
    key: 'scan',
    icon: ScanLine,
    eyebrow: 'SCAN',
    title: 'Every card, captured properly',
    body: 'Point your camera at a business card. Tessera reads names, numbers, emails and Indian addresses on your phone — no upload, no waiting.',
  },
  {
    key: 'share',
    icon: QrCode,
    eyebrow: 'SHARE',
    title: 'Your card, one scan away',
    body: 'Design a digital card and share it by QR, link or WhatsApp. People can save it without installing anything.',
  },
  {
    key: 'follow',
    icon: BellRing,
    eyebrow: 'FOLLOW UP',
    title: 'Turn meetings into relationships',
    body: 'Add notes and voice memos, rate leads at events and get reminded to follow up — all of it works offline.',
  },
];

export default function Onboarding() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const set = useSettingsStore((s) => s.set);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<'slides' | 'name'>('slides');
  const [name, setName] = useState('');
  const listRef = useRef<FlatList<Slide>>(null);

  // Must keep the same identity across renders (FlatList requirement).
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    if (viewableItems[0]?.index != null) setIndex(viewableItems[0].index);
  }, []);

  const next = () => {
    if (index < SLIDES.length - 1) listRef.current?.scrollToIndex({ index: index + 1, animated: true });
    else setStep('name');
  };

  const finish = (withSignIn = false) => {
    if (name.trim()) set('localDisplayName', name.trim());
    set('hasOnboarded', true);
    router.replace('/');
    if (withSignIn) setTimeout(() => router.push('/auth/sign-in'), 300);
  };

  if (step === 'name') {
    return (
      <View style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 20 }]}>
        <Animated.View entering={FadeInDown.duration(320)} style={styles.nameBody}>
          <Text variant="overline" color="accent">
            ONE LAST THING
          </Text>
          <Text variant="display">What should we call you?</Text>
          <Text variant="body" color="textSecondary">
            Used for greetings and to start your digital card. You can change it any time.
          </Text>
          <TextField
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            autoFocus
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="done"
            onSubmitEditing={() => finish()}
            containerStyle={styles.nameField}
          />
          <View style={[styles.privacy, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radii.md }]}>
            <ShieldCheck size={18} color={theme.colors.accent} />
            <Text variant="footnote" style={styles.flex}>
              Your contacts stay on this phone. Cloud backup is optional and only turns on when you sign in.
            </Text>
          </View>
        </Animated.View>
        <View style={styles.actions}>
          <Button label="Start using Tessera" variant="primary" size="lg" fullWidth onPress={() => finish()} />
          {isSupabaseConfigured ? (
            <Button label="I have an account — sign in" variant="ghost" fullWidth onPress={() => finish(true)} />
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.topRow}>
        <Text variant="title3" weight="bold">
          Tessera
        </Text>
        <Button label="Skip" variant="ghost" size="sm" onPress={() => setStep('name')} />
      </View>
      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.key}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item, index: i }) => (
          <View style={[styles.slide, { width }]}>
            <Illustration icon={item.icon} variant={i} />
            <Animated.View entering={FadeIn.delay(80)} style={styles.copy}>
              <Text variant="overline" color="accent">
                {item.eyebrow}
              </Text>
              <Text variant="display">{item.title}</Text>
              <Text variant="body" color="textSecondary">
                {item.body}
              </Text>
            </Animated.View>
          </View>
        )}
      />
      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dot,
                { width: i === index ? 22 : 7, backgroundColor: i === index ? theme.colors.text : theme.colors.borderStrong },
              ]}
            />
          ))}
        </View>
        <Button label={index === SLIDES.length - 1 ? 'Get started' : 'Next'} variant="primary" size="lg" onPress={next} style={styles.nextButton} />
      </View>
    </View>
  );
}

/** Layered "card stack" illustration — abstract, on-brand, no stock art. */
function Illustration({ icon: Icon, variant }: { icon: LucideIcon; variant: number }) {
  const theme = useTheme();
  const tilt = [-7, 5, -3][variant] ?? 0;
  return (
    <View style={styles.illustration}>
      <View
        style={[
          styles.illCardBack,
          { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border, transform: [{ rotate: `${tilt + 9}deg` }] },
        ]}
      />
      <View
        style={[
          styles.illCard,
          theme.shadows.lg,
          { backgroundColor: variant === 1 ? theme.colors.primary : theme.colors.surface, transform: [{ rotate: `${tilt}deg` }] },
        ]}
      >
        <View style={[styles.illBadge, { backgroundColor: theme.colors.accent }]}>
          <Icon size={26} color={theme.colors.onAccent} strokeWidth={2} />
        </View>
        <View style={styles.illLines}>
          <View style={[styles.illLine, { width: '62%', backgroundColor: variant === 1 ? 'rgba(255,255,255,0.85)' : theme.colors.text }]} />
          <View style={[styles.illLine, { width: '40%', height: 7, backgroundColor: variant === 1 ? 'rgba(255,255,255,0.4)' : theme.colors.borderStrong }]} />
          <View style={[styles.illLine, { width: '52%', height: 7, backgroundColor: variant === 1 ? 'rgba(255,255,255,0.4)' : theme.colors.borderStrong }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24 },
  slide: { flex: 1, paddingHorizontal: 28, justifyContent: 'center', gap: 36 },
  copy: { gap: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 12 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 7, borderRadius: 4 },
  nextButton: { minWidth: 150 },
  illustration: { height: 230, alignItems: 'center', justifyContent: 'center' },
  illCardBack: { position: 'absolute', width: 250, height: 150, borderRadius: 18, borderWidth: 1 },
  illCard: { width: 260, height: 156, borderRadius: 18, padding: 20, justifyContent: 'space-between' },
  illBadge: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  illLines: { gap: 8 },
  illLine: { height: 10, borderRadius: 5 },
  nameBody: { flex: 1, paddingHorizontal: 28, gap: 12 },
  nameField: { marginTop: 16 },
  privacy: { flexDirection: 'row', gap: 10, padding: 14, alignItems: 'center', marginTop: 8 },
  actions: { paddingHorizontal: 24, gap: 6 },
});
