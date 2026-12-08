import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { useSettingsStore } from '@/stores/settingsStore';

import { darkColors, lightColors, type ColorPalette } from './colors';
import { fontFamily, makeShadows, motion, radii, spacing, typography, type Shadows } from './tokens';

export interface Theme {
  dark: boolean;
  colors: ColorPalette;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  fontFamily: typeof fontFamily;
  shadows: Shadows;
  motion: typeof motion;
}

export function buildTheme(dark: boolean): Theme {
  const colors = dark ? darkColors : lightColors;
  return {
    dark,
    colors,
    spacing,
    radii,
    typography,
    fontFamily,
    shadows: makeShadows(colors.shadow, dark),
    motion,
  };
}

const lightTheme = buildTheme(false);
const darkTheme = buildTheme(true);

const ThemeContext = createContext<Theme>(lightTheme);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const mode = useSettingsStore((s) => s.themeMode);
  const dark = mode === 'dark' || (mode === 'system' && system === 'dark');
  const theme = useMemo(() => (dark ? darkTheme : lightTheme), [dark]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/**
 * Memoised style factory bound to the current theme:
 * `const styles = useThemedStyles(makeStyles)`.
 */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => factory(theme), [factory, theme]);
}
