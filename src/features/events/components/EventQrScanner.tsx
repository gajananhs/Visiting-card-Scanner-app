import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { X } from 'lucide-react-native';
import { useRef } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Text } from '@/components/ui';
import { haptics } from '@/lib/haptics';

/**
 * Full-screen QR reader for Create Event. It only reports what the code
 * contains; links are never opened from here.
 */
export function EventQrScanner({ visible, onClose, onScanned }: { visible: boolean; onClose: () => void; onScanned: (data: string) => void }) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  const onBarcode = (r: BarcodeScanningResult) => {
    if (handled.current || !r.data) return;
    handled.current = true;
    haptics.success();
    onScanned(r.data);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => {
        handled.current = false;
      }}>
      <View style={styles.black}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={visible ? onBarcode : undefined}
          />
        ) : (
          <View style={[styles.center, { padding: 24 }]}>
            <Text variant="title3" style={styles.white} align="center">
              Camera access needed
            </Text>
            <Text variant="callout" style={[styles.white, styles.dim]} align="center">
              Event Card Scanner reads the event QR code on your device. Nothing is opened until you choose to.
            </Text>
            <Button label={permission?.canAskAgain === false ? 'Camera access is off in Settings' : 'Allow camera'} onPress={() => void requestPermission()} disabled={permission?.canAskAgain === false} />
          </View>
        )}
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <IconButton icon={X} variant="glass" accessibilityLabel="Close QR scanner" onPress={onClose} iconColor="#fff" />
        </View>
        {permission?.granted ? (
          <View style={[styles.hint, { paddingBottom: insets.bottom + 32 }]} pointerEvents="none">
            <View style={styles.frame} />
            <Text variant="callout" weight="semibold" style={styles.white} align="center">
              Point at the event&apos;s QR code
            </Text>
            <Text variant="footnote" style={[styles.white, styles.dim]} align="center">
              Links are shown for you to check — never opened automatically
            </Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  white: { color: '#fff' },
  dim: { opacity: 0.75 },
  top: { position: 'absolute', top: 0, left: 16 },
  hint: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'flex-end', gap: 6, paddingHorizontal: 24 },
  frame: { width: 240, height: 240, borderRadius: 24, borderWidth: 3, borderColor: '#fff', marginBottom: 'auto', marginTop: 'auto' },
});
