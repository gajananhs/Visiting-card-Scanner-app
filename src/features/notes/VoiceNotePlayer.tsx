import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { fileExists } from '@/services/files';
import { useTheme } from '@/theme';

export function formatDuration(ms: number | null | undefined): string {
  const total = Math.max(0, Math.round((ms ?? 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Compact play / pause control with a progress track for a recorded voice note. */
export function VoiceNotePlayer({ uri, durationMs }: { uri: string | null; durationMs: number | null }) {
  const theme = useTheme();
  const available = fileExists(uri);
  const player = useAudioPlayer(available && uri ? { uri } : null, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    if (status.didJustFinish) {
      void player.seekTo(0);
      player.pause();
    }
  }, [status.didJustFinish, player]);

  const duration = status.duration > 0 ? status.duration * 1000 : (durationMs ?? 0);
  const progress = duration > 0 ? Math.min(1, (status.currentTime * 1000) / duration) : 0;
  const playing = status.playing;

  if (!available) {
    return (
      <Text variant="footnote" color="textTertiary">
        Voice note not on this device yet — it downloads during sync.
      </Text>
    );
  }

  return (
    <View style={styles.row}>
      <ScalePressable
        onPress={() => (playing ? player.pause() : player.play())}
        haptic="tap"
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice note' : 'Play voice note'}
        style={[styles.button, { backgroundColor: theme.colors.primary }]}
      >
        {playing ? (
          <Pause size={16} color={theme.colors.onPrimary} fill={theme.colors.onPrimary} />
        ) : (
          <Play size={16} color={theme.colors.onPrimary} fill={theme.colors.onPrimary} style={styles.playIcon} />
        )}
      </ScalePressable>
      <View style={[styles.track, { backgroundColor: theme.colors.surfacePressed }]}>
        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: theme.colors.accent }]} />
      </View>
      <Text variant="caption" color="textSecondary" tabular style={styles.time}>
        {playing || progress > 0 ? formatDuration(status.currentTime * 1000) : formatDuration(duration)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  playIcon: { marginLeft: 2 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  time: { minWidth: 36, textAlign: 'right' },
});
