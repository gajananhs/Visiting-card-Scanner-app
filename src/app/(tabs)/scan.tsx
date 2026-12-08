import { router } from 'expo-router';
import { CalendarDays, ChevronRight, Images, Languages, QrCode, ScanLine, Sun, WandSparkles } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import {
  Card,
  ListGroup,
  ListRow,
  ScalePressable,
  Screen,
  ScreenHeader,
  SectionHeader,
  Text,
} from '@/components/ui';
import { eventsRepo, imagesRepo } from '@/db';
import { isDocumentScannerAvailable } from '@/features/scanner/documentScanner';
import { RecentScansStrip } from '@/features/scanner/components/RecentScansStrip';
import { startScanSession } from '@/features/scanner/session';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme';

const SCRIPT_LABELS = {
  latin: 'English & Latin scripts',
  devanagari: 'Hindi, Marathi (Devanagari)',
  chinese: 'Chinese',
  japanese: 'Japanese',
  korean: 'Korean',
} as const;

export default function ScanHub() {
  const theme = useTheme();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const ocrScript = useSettingsStore((s) => s.ocrScript);
  const { data: scans } = useLiveQuery(() => imagesRepo.recentScans(10), [], ['contact_card_images', 'contacts']);
  const { data: activeEvent } = useLiveQuery(
    () => (activeEventId ? eventsRepo.getEvent(activeEventId) : Promise.resolve(null)),
    [activeEventId],
    ['networking_events'],
  );

  const openCamera = (mode?: 'qr' | 'auto') => {
    startScanSession();
    router.push(mode ? { pathname: '/scan/camera', params: { mode } } : '/scan/camera');
  };

  return (
    <Screen tabBar header={<ScreenHeader title="Scan" subtitle="Cards are read on your phone — fast, private, offline" />}>
      <ScalePressable
        onPress={() => openCamera()}
        haptic="press"
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel="Scan a business card"
        style={[styles.hero, theme.shadows.md, { backgroundColor: theme.colors.primary, borderRadius: theme.radii.xl }]}
      >
        <View style={[styles.heroIcon, { backgroundColor: theme.colors.accent }]}>
          <ScanLine size={26} color={theme.colors.onAccent} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="title3" style={{ color: theme.colors.onPrimary }}>
            Scan a business card
          </Text>
          <Text variant="footnote" style={{ color: theme.colors.onPrimary, opacity: 0.72 }}>
            Front and back · Indian numbers, addresses & GSTIN
          </Text>
        </View>
        <ChevronRight size={20} color={theme.colors.onPrimary} />
      </ScalePressable>

      <View style={styles.grid}>
        <Tile icon={QrCode} title="Scan QR" subtitle="Cards & vCards" onPress={() => openCamera('qr')} />
        {isDocumentScannerAvailable() ? (
          <Tile icon={WandSparkles} title="Auto scan" subtitle="Edge detection" onPress={() => openCamera('auto')} />
        ) : (
          <Tile icon={Images} title="From photos" subtitle="Pick an image" onPress={() => openCamera()} />
        )}
      </View>

      <SectionHeader title="Event mode" style={styles.section} />
      <Card
        padded
        onPress={() => router.push(activeEvent ? { pathname: '/events/[id]', params: { id: activeEvent.id } } : '/events')}
        style={styles.eventCard}
        accessibilityLabel={activeEvent ? `Event mode on: ${activeEvent.name}` : 'Set up event mode'}
      >
        <View style={[styles.eventIcon, { backgroundColor: activeEvent ? theme.colors.accentSoft : theme.colors.surfaceMuted }]}>
          <CalendarDays size={20} color={activeEvent ? theme.colors.accent : theme.colors.textSecondary} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{activeEvent ? activeEvent.name : 'At a conference or expo?'}</Text>
          <Text variant="footnote" color="textSecondary">
            {activeEvent
              ? 'On — new scans are tagged to this event and the camera stays open between cards.'
              : 'Turn on event mode to scan a stack of cards quickly and rate leads hot, warm or cold.'}
          </Text>
        </View>
        <ChevronRight size={18} color={theme.colors.textTertiary} />
      </Card>

      {scans && scans.length ? (
        <>
          <SectionHeader title="Recent scans" actionLabel="All contacts" onAction={() => router.push('/contacts')} style={styles.section} />
          <RecentScansStrip scans={scans} />
        </>
      ) : null}

      <SectionHeader title="Better scans" style={styles.section} />
      <ListGroup>
        <ListRow
          icon={Sun}
          title="Use even light, avoid glare"
          subtitle="Tilt glossy cards slightly; turn on the torch in dim rooms"
        />
        <ListRow
          icon={Languages}
          title="Recognition language"
          subtitle={SCRIPT_LABELS[ocrScript]}
          chevron
          onPress={() => router.push('/settings/scanner')}
        />
      </ListGroup>
    </Screen>
  );
}

function Tile({
  icon: Icon,
  title,
  subtitle,
  onPress,
}: {
  icon: typeof QrCode;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      haptic="tap"
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        styles.tile,
        theme.shadows.xs,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg },
      ]}
    >
      <View style={[styles.tileIcon, { backgroundColor: theme.colors.accentSoft }]}>
        <Icon size={20} color={theme.colors.accent} />
      </View>
      <Text variant="bodyStrong">{title}</Text>
      <Text variant="footnote" color="textSecondary">
        {subtitle}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, marginTop: 4 },
  heroIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', gap: 12, marginTop: 12 },
  tile: { flex: 1, padding: 14, gap: 4, borderWidth: StyleSheet.hairlineWidth },
  tileIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  section: { marginTop: 28 },
  eventCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eventIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
