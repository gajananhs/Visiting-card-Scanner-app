import type { LucideIcon } from 'lucide-react-native';
import { forwardRef, useState, type ReactNode } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  helper?: string;
  error?: string;
  icon?: LucideIcon;
  /** Element rendered at the right edge of the input (e.g. a remove button). */
  trailing?: ReactNode;
  /** Small indicator rendered next to the label (e.g. OCR confidence). */
  labelAccessory?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  dense?: boolean;
}

export const TextField = forwardRef<TextInputInstance, TextFieldProps>(function TextField(
  { label, helper, error, icon: Icon, trailing, labelAccessory, containerStyle, dense, multiline, onFocus, onBlur, ...rest },
  ref,
) {
  const theme = useTheme();
  const c = theme.colors;
  const [focused, setFocused] = useState(false);
  const borderColor = error ? c.danger : focused ? c.text : c.border;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <View style={styles.labelRow}>
          <Text variant="footnote" weight="medium" color="textSecondary">
            {label}
          </Text>
          {labelAccessory}
        </View>
      ) : null}
      <View
        style={[
          styles.field,
          {
            minHeight: multiline ? 96 : dense ? 44 : 50,
            backgroundColor: focused ? c.surface : c.surfaceMuted,
            borderColor,
            borderRadius: theme.radii.md,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        {Icon ? (
          <Icon size={18} color={c.textTertiary} strokeWidth={2} style={multiline ? { marginTop: 14 } : undefined} />
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={c.textTertiary}
          selectionColor={c.accent}
          cursorColor={c.accent}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          maxFontSizeMultiplier={1.5}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: c.text,
              fontFamily: theme.fontFamily.regular,
              paddingVertical: multiline ? 12 : 0,
              minHeight: multiline ? 96 : undefined,
            },
          ]}
        />
        {trailing}
      </View>
      {error ? (
        <Text variant="caption" color="danger" style={styles.helper}>
          {error}
        </Text>
      ) : helper ? (
        <Text variant="caption" color="textTertiary" style={styles.helper}>
          {helper}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  field: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 16, height: '100%' },
  helper: { paddingHorizontal: 2 },
});
