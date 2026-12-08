/**
 * Tessera colour system.
 *
 * One neutral ramp, one brand accent (a deep "pine" green) and four semantic
 * colours. Everything else in the app is derived from these tokens so that the
 * light and dark themes stay consistent.
 */

export interface ColorPalette {
  /** App canvas behind cards. */
  background: string;
  /** Cards, sheets, list groups. */
  surface: string;
  /** Inputs, chips, subtle fills. */
  surfaceMuted: string;
  /** Pressed / selected rows. */
  surfacePressed: string;
  /** Elevated surfaces on top of `surface` (popovers, dialogs). */
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;
  /** High-emphasis actions (primary buttons, scan button). */
  primary: string;
  onPrimary: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  overlay: string;
  /** Camera / scanner chrome is always dark regardless of theme. */
  scrim: string;
  shadow: string;
}

export const lightColors: ColorPalette = {
  background: '#F6F6F3',
  surface: '#FFFFFF',
  surfaceMuted: '#F0EFEB',
  surfacePressed: '#EAE9E4',
  surfaceElevated: '#FFFFFF',
  border: '#E6E5E0',
  borderStrong: '#D3D2CC',
  text: '#14161A',
  textSecondary: '#5C616B',
  textTertiary: '#8B9099',
  textInverse: '#FFFFFF',
  primary: '#14161A',
  onPrimary: '#FFFFFF',
  accent: '#0D8A72',
  accentSoft: '#E2F2ED',
  onAccent: '#FFFFFF',
  success: '#15803D',
  successSoft: '#E6F4EA',
  warning: '#B25E09',
  warningSoft: '#FCF1E1',
  danger: '#D1342A',
  dangerSoft: '#FBE9E7',
  info: '#2F5FD0',
  infoSoft: '#E7EEFB',
  overlay: 'rgba(20, 22, 26, 0.45)',
  scrim: '#0B0C0E',
  shadow: '#101114',
};

export const darkColors: ColorPalette = {
  background: '#0E0F11',
  surface: '#17181B',
  surfaceMuted: '#202125',
  surfacePressed: '#26272C',
  surfaceElevated: '#1D1E22',
  border: '#2A2B30',
  borderStrong: '#3A3B41',
  text: '#F2F2EF',
  textSecondary: '#A6AAB2',
  textTertiary: '#70747D',
  textInverse: '#14161A',
  primary: '#F2F2EF',
  onPrimary: '#14161A',
  accent: '#34C3A2',
  accentSoft: '#13302A',
  onAccent: '#06110E',
  success: '#4ADE80',
  successSoft: '#123020',
  warning: '#F5A524',
  warningSoft: '#33240C',
  danger: '#F87068',
  dangerSoft: '#3A1715',
  info: '#7EA6FF',
  infoSoft: '#16233F',
  overlay: 'rgba(0, 0, 0, 0.6)',
  scrim: '#0B0C0E',
  shadow: '#000000',
};

/**
 * Curated accent colours offered in the digital-card builder. Deliberately few:
 * each one is tuned to look good on light and dark card templates.
 */
export const cardAccentPalette = [
  '#0D8A72', // pine
  '#14161A', // ink
  '#2F5FD0', // cobalt
  '#6D4AE0', // iris
  '#C2410C', // ember
  '#B8860B', // brass
  '#BE185D', // rose
  '#0E7490', // lagoon
] as const;

/** Soft, deterministic avatar backgrounds (paired with dark foregrounds). */
export const avatarTints = [
  { bg: '#E2F2ED', fg: '#0B6B58' },
  { bg: '#E7EEFB', fg: '#2348A6' },
  { bg: '#F1EAFD', fg: '#5B39C4' },
  { bg: '#FCEFE6', fg: '#A3400F' },
  { bg: '#FBF3DD', fg: '#8A6508' },
  { bg: '#FCE8F0', fg: '#A3164F' },
  { bg: '#E3F4F7', fg: '#0E6276' },
  { bg: '#EFEFEA', fg: '#3F434B' },
] as const;
