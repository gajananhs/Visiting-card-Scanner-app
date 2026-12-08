import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

/** Small OCR confidence indicator: a dot plus a short label for accessibility. */
export function ConfidenceDot({ level, showLabel = true }: { level: ConfidenceLevel; showLabel?: boolean }) {
  const { colors } = useTheme();
  const color = level === 'high' ? colors.success : level === 'medium' ? colors.warning : colors.danger;
  const label = level === 'high' ? 'Confident' : level === 'medium' ? 'Check' : 'Unsure';
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`OCR confidence ${level}`}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      {showLabel ? (
        <Text variant="caption" style={{ color }}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
