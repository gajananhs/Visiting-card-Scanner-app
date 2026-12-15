import { CameraView, useCameraPermissions, type BarcodeScanningResult, type FlashMode } from 'expo-camera';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import {
  CalendarDays,
  Camera,
  Flashlight,
  FlashlightOff,
  Images,
  QrCode,
  RectangleHorizontal,
  RectangleVertical,
  ScanText,
  WandSparkles,
  X,
  Zap,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, ScalePressable, SegmentedControl, Text } from '@/components/ui';
import { eventsRepo } from '@/db';
import { isOcrAvailable } from '@/features/ocr/engine';
import { handleScannedQr } from '@/features/scanner/qr';
import { isDocumentScannerAvailable, scanWithDocumentScanner } from '@/features/scanner/documentScanner';
import { frameRect, type Size } from '@/features/scanner/geometry';
import { processCapture, processPicked, processUri } from '@/features/scanner/imageProcessing';
import { recognizeCurrentScan } from '@/features/scanner/recognize';
import { ScanOverlay } from '@/features/scanner/components/ScanOverlay';
import { haptics } from '@/lib/haptics';
import { uuid } from '@/lib/ids';
import { useScanStore, type ScanPage } from '@/stores/scanStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

type Mode = 'card' | 'qr';
type Light = 'off' | 'auto' | 'torch';

export default function CameraScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const pages = useScanStore((s) => s.pages);
  const eventId = useScanStore((s) => s.eventId);
  const batch = useScanStore((s) => s.batch);
  const savedInSession = useScanStore((s) => s.savedInSession);
  const addPage = useScanStore((s) => s.addPage);

  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'qr' ? 'qr' : 'card');
  const [light, setLight] = useState<Light>('off');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [preview, setPreview] = useState<Size>({ width: 0, height: 0 });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [askBack, setAskBack] = useState(false);
  const [eventInfo, setEventInfo] = useState<{ id: string; name: string | null } | null>(null);
  const eventName = eventId && eventInfo?.id === eventId ? eventInfo.name : null;
  const qrHandled = useRef(false);

  const side = pages.some((p) => p.side === 'front') ? 'back' : 'front';
  const front = pages.find((p) => p.side === 'front');
  const frame = useMemo(() => frameRect(preview, orientation), [preview, orientation]);
  const ocrReady = isOcrAvailable();
  const autoScanAvailable = isDocumentScannerAvailable();

  useEffect(() => {
    if (!eventId) return;
    eventsRepo
      .getEvent(eventId)
      .then((e) => setEventInfo({ id: eventId, name: e?.name ?? null }))
      .catch(() => setEventInfo({ id: eventId, name: null }));
  }, [eventId]);

  useEffect(() => {
    if (mode === 'qr') qrHandled.current = false;
  }, [mode]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setPreview({ width, height });
  };

  const close = () => {
    useScanStore.getState().clearCapture();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const goToReview = useCallback(() => {
    setAskBack(false);
    router.replace('/scan/review');
    void recognizeCurrentScan();
  }, []);

  const afterPage = useCallback(
    (page: ScanPage) => {
      addPage(page);
      haptics.success();
      if (page.side === 'front') setAskBack(true);
      else goToReview();
    },
    [addPage, goToReview],
  );

  const capture = async () => {
    if (!cameraRef.current || busy || !ready) return;
    setBusy(true);
    haptics.press();
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.92, exif: false });
      const processed = await processCapture(photo, { preview, frame });
      afterPage({ id: uuid(), side, ...processed });
    } catch (e) {
      haptics.error();
      toast.error(e instanceof Error ? `Couldn't capture: ${e.message}` : "Couldn't capture the photo.");
    } finally {
      setBusy(false);
    }
  };

  const pickFromGallery = async () => {
    if (busy) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 1,
    });
    if (res.canceled || !res.assets?.[0]) return;
    setBusy(true);
    try {
      const a = res.assets[0];
      const processed = await processPicked({ uri: a.uri, width: a.width, height: a.height });
      afterPage({ id: uuid(), side, ...processed });
    } catch {
      toast.error("Couldn't open that image.");
    } finally {
      setBusy(false);
    }
  };

  const autoScan = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await scanWithDocumentScanner(side === 'front' ? 2 : 1);
      if (res.cancelled) return;
      const processed = await Promise.all(res.images.map((uri) => processUri(uri)));
      processed.forEach((p, i) => {
        const pageSide = side === 'back' || i > 0 ? 'back' : 'front';
        addPage({ id: uuid(), side: pageSide, ...p });
      });
      haptics.success();
      if (processed.length === 1 && side === 'front') setAskBack(true);
      else goToReview();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The automatic scanner is unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const autoStarted = useRef(false);
  useEffect(() => {
    if (params.mode !== 'auto' || autoStarted.current || !autoScanAvailable) return;
    autoStarted.current = true;
    void autoScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.mode, autoScanAvailable]);

  const onBarcode = useCallback(async (result: BarcodeScanningResult) => {
    if (qrHandled.current) return;
    qrHandled.current = true;
    haptics.success();
    const handled = await handleScannedQr(result.data);
    if (!handled) {
      // Let the user try another code after a short pause.
      setTimeout(() => {
        qrHandled.current = false;
      }, 1500);
    }
  }, []);

  const flashProp: FlashMode = light === 'auto' ? 'auto' : 'off';
  const LightIcon = light === 'torch' ? Flashlight : light === 'auto' ? Zap : FlashlightOff;
  const lightLabel = light === 'torch' ? 'Torch on' : light === 'auto' ? 'Auto flash' : 'Flash off';
  const cycleLight = () => setLight((l) => (l === 'off' ? 'auto' : l === 'auto' ? 'torch' : 'off'));

  if (!permission) return <View style={styles.black} />;

  if (!permission.granted) {
    return (
      <View style={[styles.black, styles.permission, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.permissionTop}>
          <IconButton icon={X} variant="glass" accessibilityLabel="Close" onPress={close} iconColor="#fff" />
        </View>
        <View style={styles.permissionBody}>
          <View style={[styles.permissionIcon, { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
            <Camera size={34} color="#fff" strokeWidth={1.8} />
          </View>
          <Text variant="title2" align="center" style={styles.white}>
            Allow camera to scan cards
          </Text>
          <Text variant="body" align="center" style={styles.muted}>
            Event Card Scanner reads business cards on your phone. Photos never leave your device unless you turn on cloud
            backup.
          </Text>
        </View>
        <View style={styles.permissionActions}>
          {permission.canAskAgain ? (
            <Button label="Allow camera" variant="accent" size="lg" fullWidth onPress={() => void requestPermission()} />
          ) : (
            <Button label="Open Settings" variant="accent" size="lg" fullWidth onPress={() => void Linking.openSettings()} />
          )}
          <Button label="Choose from gallery" variant="secondary" fullWidth onPress={pickFromGallery} />
          {autoScanAvailable ? (
            <Button label="Use automatic scanner" variant="secondary" fullWidth onPress={autoScan} />
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.black}>
      <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          flash={flashProp}
          enableTorch={light === 'torch'}
          autofocus="on"
          animateShutter={false}
          onCameraReady={() => setReady(true)}
          onMountError={(e) => toast.error(e.message || 'Camera unavailable')}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={mode === 'qr' ? onBarcode : undefined}
        />
        {mode === 'card' ? (
          <ScanOverlay size={preview} frame={frame} color={theme.colors.accent} busy={busy} />
        ) : (
          <QrOverlay size={preview} color={theme.colors.accent} />
        )}
      </View>

      {/* Top bar */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <IconButton icon={X} variant="glass" accessibilityLabel="Close scanner" onPress={close} iconColor="#fff" />
        <View style={styles.topCenter}>
          {eventName ? (
            <View style={styles.pill}>
              <CalendarDays size={13} color="#fff" />
              <Text variant="caption" weight="semibold" style={styles.white} numberOfLines={1}>
                {eventName}
                {batch && savedInSession ? ` · ${savedInSession} saved` : ''}
              </Text>
            </View>
          ) : batch && savedInSession ? (
            <View style={styles.pill}>
              <Text variant="caption" weight="semibold" style={styles.white}>
                {savedInSession} saved
              </Text>
            </View>
          ) : null}
        </View>
        <IconButton
          icon={LightIcon}
          variant="glass"
          accessibilityLabel={lightLabel}
          onPress={cycleLight}
          iconColor={light === 'off' ? '#fff' : theme.colors.accent}
        />
      </View>

      {/* Guidance */}
      {mode === 'card' && preview.height > 0 ? (
        <View pointerEvents="box-none" style={[styles.guide, { top: frame.y + frame.height + 18 }]}>
          <Animated.View key={side} entering={FadeIn.duration(250)} style={styles.sidePill}>
            <Text variant="footnote" weight="semibold" style={styles.white}>
              {side === 'front' ? 'Front of card' : 'Back of card'}
            </Text>
          </Animated.View>
          <Text variant="footnote" align="center" style={styles.muted}>
            Fit the card inside the frame · avoid glare
          </Text>
          {!ocrReady ? (
            <Text variant="caption" align="center" style={styles.warn}>
              Text recognition needs a development build — you can still capture and type details.
            </Text>
          ) : null}
        </View>
      ) : null}
      {mode === 'qr' ? (
        <View pointerEvents="none" style={[styles.guide, { top: preview.height / 2 + preview.width * 0.36 + 20 }]}>
          <Text variant="footnote" align="center" style={styles.muted}>
            Point at a digital card, vCard or contact QR code
          </Text>
        </View>
      ) : null}

      {/* Bottom controls */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
        {askBack && front ? (
          <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOut.duration(150)} style={styles.backPrompt}>
            <Image source={{ uri: front.uri }} style={styles.thumb} contentFit="cover" />
            <View style={styles.backCopy}>
              <Text variant="bodyStrong" style={styles.white}>
                Front captured
              </Text>
              <Text variant="footnote" style={styles.muted}>
                Does the back have details too?
              </Text>
            </View>
            <View style={styles.backActions}>
              <Button label="Scan back" variant="secondary" size="sm" onPress={() => setAskBack(false)} />
              <Button label="Done" variant="accent" size="sm" onPress={goToReview} />
            </View>
          </Animated.View>
        ) : (
          <>
            <SegmentedControl
              onDark
              options={[
                { label: 'Card', value: 'card' },
                { label: 'QR code', value: 'qr' },
              ]}
              value={mode}
              onChange={(m) => setMode(m as Mode)}
              style={styles.segment}
            />
            <View style={styles.controls}>
              <ControlButton
                icon={Images}
                label="Gallery"
                onPress={pickFromGallery}
                disabled={busy}
              />
              {mode === 'card' ? (
                <ScalePressable
                  onPress={capture}
                  disabled={busy || !ready}
                  haptic={false}
                  scaleTo={0.9}
                  accessibilityRole="button"
                  accessibilityLabel={`Capture ${side} of card`}
                  style={styles.shutterOuter}
                >
                  <View style={[styles.shutterInner, { backgroundColor: busy ? 'rgba(255,255,255,0.6)' : '#fff' }]}>
                    {busy ? <ActivityIndicator color="#111" /> : <ScanText size={26} color="#111" strokeWidth={2} />}
                  </View>
                </ScalePressable>
              ) : (
                <View style={[styles.shutterOuter, styles.shutterQr]}>
                  <QrCode size={30} color="#fff" strokeWidth={1.8} />
                </View>
              )}
              {mode === 'card' && autoScanAvailable ? (
                <ControlButton icon={WandSparkles} label="Auto" onPress={autoScan} disabled={busy} />
              ) : mode === 'card' ? (
                <ControlButton
                  icon={orientation === 'landscape' ? RectangleVertical : RectangleHorizontal}
                  label={orientation === 'landscape' ? 'Vertical' : 'Horizontal'}
                  onPress={() => setOrientation((o) => (o === 'landscape' ? 'portrait' : 'landscape'))}
                />
              ) : (
                <View style={styles.controlSpacer} />
              )}
            </View>
            {mode === 'card' && autoScanAvailable ? (
              <ScalePressable
                onPress={() => setOrientation((o) => (o === 'landscape' ? 'portrait' : 'landscape'))}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={`Frame: ${orientation}. Switch`}
                style={styles.orientation}
              >
                {orientation === 'landscape' ? (
                  <RectangleHorizontal size={14} color="rgba(255,255,255,0.8)" />
                ) : (
                  <RectangleVertical size={14} color="rgba(255,255,255,0.8)" />
                )}
                <Text variant="caption" style={styles.muted}>
                  {orientation === 'landscape' ? 'Horizontal card' : 'Vertical card'}
                </Text>
              </ScalePressable>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

function ControlButton({
  icon: Icon,
  label,
  onPress,
  disabled,
}: {
  icon: typeof Images;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <ScalePressable
      onPress={onPress}
      disabled={disabled}
      haptic="tap"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.control}
    >
      <View style={styles.controlIcon}>
        <Icon size={22} color="#fff" strokeWidth={1.9} />
      </View>
      <Text variant="caption" weight="medium" style={styles.muted}>
        {label}
      </Text>
    </ScalePressable>
  );
}

function QrOverlay({ size, color }: { size: Size; color: string }) {
  if (!size.width) return null;
  const side = size.width * 0.66;
  const frame = { x: (size.width - side) / 2, y: size.height / 2 - side / 2 - size.height * 0.04, width: side, height: side };
  return <ScanOverlay size={size} frame={frame} color={color} />;
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000' },
  white: { color: '#fff' },
  muted: { color: 'rgba(255,255,255,0.72)' },
  warn: { color: '#F6C177', marginTop: 4, paddingHorizontal: 24 },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  topCenter: { flex: 1, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    maxWidth: '100%',
  },
  guide: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 8 },
  sidePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(13,138,114,0.9)',
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, gap: 18, alignItems: 'center' },
  segment: { width: 220 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 12 },
  control: { width: 72, alignItems: 'center', gap: 6 },
  controlIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  controlSpacer: { width: 72 },
  shutterOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterQr: { borderColor: 'rgba(255,255,255,0.35)' },
  shutterInner: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  orientation: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, minHeight: 32 },
  backPrompt: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(28,29,33,0.94)',
  },
  thumb: { width: 64, height: 40, borderRadius: 6, backgroundColor: '#222' },
  backCopy: { flex: 1, minWidth: 140, gap: 2 },
  backActions: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
  permission: { paddingHorizontal: 24, justifyContent: 'space-between' },
  permissionTop: { flexDirection: 'row' },
  permissionBody: { alignItems: 'center', gap: 14, paddingHorizontal: 8 },
  permissionIcon: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  permissionActions: { gap: 8 },
});

