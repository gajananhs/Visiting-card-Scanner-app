import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useTheme, type ColorPalette, type FontWeightName, type TypographyVariant } from '@/theme';

export type TextColor = keyof Pick<
  ColorPalette,
  | 'text'
  | 'textSecondary'
  | 'textTertiary'
  | 'textInverse'
  | 'accent'
  | 'danger'
  | 'success'
  | 'warning'
  | 'info'
  | 'onPrimary'
  | 'onAccent'
>;

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  color?: TextColor;
  weight?: FontWeightName;
  align?: TextStyle['textAlign'];
  tabular?: boolean;
}

export function Text({
  variant = 'body',
  color = 'text',
  weight,
  align,
  tabular,
  style,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const t = theme.typography[variant];
  const uppercase = 'uppercase' in t && t.uppercase;
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        {
          fontFamily: theme.fontFamily[weight ?? t.weight],
          fontSize: t.fontSize,
          lineHeight: t.lineHeight,
          letterSpacing: t.letterSpacing,
          color: theme.colors[color],
          textAlign: align,
          textTransform: uppercase ? 'uppercase' : undefined,
          fontVariant: tabular ? ['tabular-nums'] : undefined,
        },
        style,
      ]}
    />
  );
}
