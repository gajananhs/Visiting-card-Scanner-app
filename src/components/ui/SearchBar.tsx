import { Search, X } from 'lucide-react-native';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

export interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  autoFocus?: boolean;
}

export function SearchBar({ value, onChangeText, placeholder = 'Search', style, autoFocus }: SearchBarProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.base, { backgroundColor: c.surfaceMuted, borderRadius: theme.radii.md }, style]}>
      <Search size={18} color={c.textTertiary} strokeWidth={2} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.textTertiary}
        selectionColor={c.accent}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="never"
        autoFocus={autoFocus}
        accessibilityLabel={placeholder}
        maxFontSizeMultiplier={1.4}
        style={[styles.input, { color: c.text, fontFamily: theme.fontFamily.regular }]}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          style={[styles.clear, { backgroundColor: c.textTertiary }]}
        >
          <X size={11} color={c.surface} strokeWidth={3} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12 },
  input: { flex: 1, fontSize: 16, height: '100%' },
  clear: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
