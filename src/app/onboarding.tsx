import {
  AlertCircle,
  Check,
  Contact,
  LogIn,
  QrCode,
  ScanLine,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions, type ListViewToken } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { useGoogleSignIn } from '@/features/auth/useGoogleSignIn';
import { PendingInviteBanner } from '@/features/events/shared/PendingInviteBanner';
import { usePendingInviteStore } from '@/features/events/shared/deferred';
import { APP_NAME } from '@/lib/brand';
import { isClerkConfigured } from '@/services/clerk';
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
    eyebrow: 'SCAN BUSINESS CARDS',
    title: 'Every card, captured properly',
    body: 'Point your camera at a business card. Names, phone numbers, emails and addresses are read on your phone in seconds.',
  },
  {
    key: 'organize',
    icon: Contact,
    eyebrow: 'CONTACTS & EVENT LEADS',
    title: 'Contacts and leads, organised',
    body: 'Save and organise contacts with tags and notes. At events, capture every visitor as a lead, rate them and export the list.',
  },
  {
    key: 'share',
    icon: QrCode,
    eyebrow: 'DIGITAL CARDS & FOLLOW-UPS',
    title: 'Share your card. Never miss a follow-up.',
    body: 'Create digital business cards and share them by QR code or link. Set reminders so every follow-up happens on time.',
  },
];

/** What the app does, repeated on the sign-in step so it stands on its own. */
const FEATURES = [
  'Scan business cards',
  'Save and organise contacts',
  'Manage event leads',
  'Create and share digital business cards',
  'Track follow-ups',
];

/**
 * Welcome → (optional intro slides) → Continue with Google. Signing in is
 * required: the rest of the app (the `(app)` route group) only exists once
 * Clerk reports a session, so finishing here is the only way in. People who
 * have seen the intro before (or signed out) start at the sign-in step.
 */
export default function Onboarding() {
  const hasOnboarded = useSettingsStore((s) => s.hasOnboarded);
  // Someone arriving with an invitation goes straight to sign-in.
  const invited = usePendingInviteStore((s) => s.pending !== null);
  const [step, setStep] = useState<'slides' | 'auth'>(hasOnboarded ? 'auth' : 'slides');
  if (step === 'auth' || invited) return <SignInStep />;
  return <Slides onDone={() => setStep('auth')} />;
}

function Slides({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);

  // Must keep the same identity across renders (FlatList requirement).
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    if (viewableItems[0]?.index != null) setIndex(viewableItems[0].index);
  }, []);

  const next = () => {
    if (index < SLIDES.length - 1) listRef.current?.scrollToIndex({ index: index + 1, animated: true });
    else onDone();
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.topRow}>
        <Text variant="callout" weight="bold" numberOfLines={1} style={styles.flex}>
          {APP_NAME}
        </Text>
        <Button label="Skip intro" variant="ghost" size="sm" onPress={onDone} testID="skip-intro" />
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
        <Button
          label={index === SLIDES.length - 1 ? 'Continue' : 'Next'}
          variant="primary"
          size="lg"
          onPress={next}
          style={styles.nextButton}
          testID="onboarding-next"
        />
      </View>
    </View>
  );
}

function SignInStep() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 20 }]}>
      <ScrollView contentContainerStyle={styles.authBody} bounces={false}>
        <Animated.View entering={FadeInDown.duration(320)} style={styles.authBody}>
          <View style={[styles.logo, { backgroundColor: theme.colors.accent }]}>
            <ScanLine size={30} color={theme.colors.onAccent} strokeWidth={2} />
          </View>
          <Text variant="display" accessibilityRole="header">
            {APP_NAME}
          </Text>
          <Text variant="body" color="textSecondary">
            Sign in with your Google account to continue. New here? Your account is created automatically.
          </Text>
          <PendingInviteBanner />
          <View style={styles.features}>
            {FEATURES.map((f) => (
              <View key={f} style={styles.feature}>
                <Check size={16} color={theme.colors.accent} strokeWidth={2.5} />
                <Text variant="callout">{f}</Text>
              </View>
            ))}
          </View>
          <View style={[styles.privacy, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radii.md }]}>
            <ShieldCheck size={18} color={theme.colors.accent} />
            <Text variant="footnote" style={styles.flex}>
              Your contacts, events and cards are private to your account and backed up securely.
            </Text>
          </View>
        </Animated.View>
      </ScrollView>
      <View style={styles.actions}>{isClerkConfigured ? <GoogleButton /> : <NotConfigured />}</View>
    </View>
  );
}

function GoogleButton() {
  const theme = useTheme();
  const signInWithGoogle = useGoogleSignIn();
  const set = useSettingsStore((s) => s.set);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const onPress = async () => {
    setBusy(true);
    setProblem(null);
    try {
      if (await signInWithGoogle()) {
        // The session is active: the root navigator now opens the app at Home.
        set('hasOnboarded', true);
      } else {
        setProblem('Sign-in was cancelled. Continue with Google to use the app.');
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Google sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {problem ? (
        <View style={styles.problem} accessibilityLiveRegion="polite">
          <AlertCircle size={16} color={theme.colors.danger} />
          <Text variant="footnote" color="danger" style={styles.flex}>
            {problem}
          </Text>
        </View>
      ) : null}
      <Button
        label="Continue with Google"
        icon={LogIn}
        variant="primary"
        size="lg"
        fullWidth
        loading={busy}
        onPress={() => void onPress()}
        testID="continue-with-google"
      />
      <Text variant="caption" color="textTertiary" align="center">
        One button for new and returning users. We never see your Google password.
      </Text>
    </>
  );
}

function NotConfigured() {
  return (
    <View style={styles.problem}>
      <AlertCircle size={16} />
      <Text variant="footnote" color="danger" style={styles.flex}>
        Sign-in is not set up in this build, so the app cannot be used. Developers: set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
        (see docs/CLERK_SETUP.md).
      </Text>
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
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 24 },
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
  authBody: { paddingHorizontal: 28, gap: 14 },
  logo: { width: 60, height: 60, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  features: { gap: 10, marginTop: 6 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  privacy: { flexDirection: 'row', gap: 10, padding: 14, alignItems: 'center', marginTop: 8 },
  actions: { paddingHorizontal: 24, gap: 10, paddingTop: 12 },
  problem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
