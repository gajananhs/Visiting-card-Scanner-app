import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/** 4-pt spacing scale. */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  giant: 56,
} as const;

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  pill: 999,
} as const;

/** Minimum touch target recommended by both Apple HIG and Material. */
export const hitTarget = 44;

export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export type FontWeightName = keyof typeof fontFamily;

type TypeStyle = Pick<TextStyle, 'fontSize' | 'lineHeight' | 'letterSpacing'> & {
  weight: FontWeightName;
  uppercase?: boolean;
};

export const typography = {
  display: { fontSize: 32, lineHeight: 38, letterSpacing: -0.8, weight: 'semibold' },
  title1: { fontSize: 26, lineHeight: 32, letterSpacing: -0.5, weight: 'semibold' },
  title2: { fontSize: 21, lineHeight: 27, letterSpacing: -0.3, weight: 'semibold' },
  title3: { fontSize: 17, lineHeight: 23, letterSpacing: -0.2, weight: 'semibold' },
  body: { fontSize: 16, lineHeight: 23, letterSpacing: -0.1, weight: 'regular' },
  bodyStrong: { fontSize: 16, lineHeight: 23, letterSpacing: -0.1, weight: 'medium' },
  callout: { fontSize: 15, lineHeight: 21, letterSpacing: -0.1, weight: 'regular' },
  subhead: { fontSize: 14, lineHeight: 19, letterSpacing: 0, weight: 'regular' },
  footnote: { fontSize: 13, lineHeight: 18, letterSpacing: 0, weight: 'regular' },
  caption: { fontSize: 12, lineHeight: 16, letterSpacing: 0.1, weight: 'regular' },
  overline: { fontSize: 11, lineHeight: 14, letterSpacing: 0.7, weight: 'semibold', uppercase: true },
} as const satisfies Record<string, TypeStyle>;

export type TypographyVariant = keyof typeof typography;

function shadow(y: number, blur: number, opacity: number, elevation: number, color: string): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: {
      shadowColor: color,
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity,
      shadowRadius: blur,
    },
    default: { elevation, shadowColor: color },
  });
}

export function makeShadows(color: string, dark: boolean) {
  const k = dark ? 2.2 : 1;
  return {
    none: {} as ViewStyle,
    xs: shadow(1, 2, 0.04 * k, 1, color),
    sm: shadow(2, 8, 0.05 * k, 2, color),
    md: shadow(6, 16, 0.07 * k, 4, color),
    lg: shadow(12, 28, 0.12 * k, 10, color),
  };
}

export type Shadows = ReturnType<typeof makeShadows>;

export const motion = {
  fast: 140,
  base: 220,
  slow: 320,
  spring: { damping: 18, stiffness: 240, mass: 0.9 },
  pressScale: 0.97,
} as const;
