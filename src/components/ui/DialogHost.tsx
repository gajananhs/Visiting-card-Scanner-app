import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { useDialogStore } from '@/stores/dialogStore';
import { useTheme } from '@/theme';

import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Text } from './Text';

/**
 * Renders the app-wide confirmation dialog and action sheet requested through
 * `confirm()` / `actionSheet()` in `dialogStore`. Mounted once in the root layout.
 */
export function DialogHost() {
  const theme = useTheme();
  const pending = useDialogStore((s) => s.pending);
  const resolve = useDialogStore((s) => s.resolve);

  const confirmPending = pending?.type === 'confirm' ? pending : null;
  const sheetPending = pending?.type === 'sheet' ? pending : null;

  return (
    <>
      <Modal
        transparent
        visible={!!confirmPending}
        animationType="none"
        onRequestClose={() => resolve(false)}
        statusBarTranslucent
      >
        {confirmPending ? (
          <Animated.View entering={FadeIn.duration(140)} style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => resolve(false)} accessibilityLabel="Cancel" />
            <Animated.View
              entering={ZoomIn.duration(180).springify().damping(20)}
              accessibilityViewIsModal
              accessibilityRole="alert"
              style={[
                styles.dialog,
                { backgroundColor: theme.colors.surfaceElevated, borderRadius: theme.radii.xl },
                theme.shadows.lg,
              ]}
            >
              <Text variant="title3" align="center">
                {confirmPending.options.title}
              </Text>
              {confirmPending.options.message ? (
                <Text variant="callout" color="textSecondary" align="center">
                  {confirmPending.options.message}
                </Text>
              ) : null}
              <View style={styles.dialogActions}>
                <Button
                  label={confirmPending.options.cancelLabel ?? 'Cancel'}
                  variant="secondary"
                  onPress={() => resolve(false)}
                  style={styles.flex}
                />
                <Button
                  label={confirmPending.options.confirmLabel ?? 'Confirm'}
                  variant={confirmPending.options.destructive ? 'danger' : 'primary'}
                  onPress={() => resolve(true)}
                  style={styles.flex}
                />
              </View>
            </Animated.View>
          </Animated.View>
        ) : null}
      </Modal>

      <BottomSheet
        visible={!!sheetPending}
        onClose={() => resolve(null)}
        title={sheetPending?.options.title}
        subtitle={sheetPending?.options.message}
      >
        <View style={styles.sheetOptions}>
          {sheetPending?.options.options.map((o) => (
            <Pressable
              key={o.value}
              onPress={() => resolve(o.value)}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              style={({ pressed }) => [
                styles.sheetOption,
                { backgroundColor: pressed ? theme.colors.surfacePressed : theme.colors.surfaceMuted, borderRadius: theme.radii.md },
              ]}
            >
              <Text variant="bodyStrong" color={o.destructive ? 'danger' : 'text'}>
                {o.label}
              </Text>
              {o.description ? (
                <Text variant="footnote" color="textSecondary">
                  {o.description}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Button label="Cancel" variant="ghost" onPress={() => resolve(null)} />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 360, padding: 24, gap: 10 },
  dialogActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  sheetOptions: { gap: 8 },
  sheetOption: { paddingHorizontal: 16, paddingVertical: 14, gap: 2 },
});
