import { defaultConfig } from '@tamagui/config/v4'
import { RADIUS, spaceTokens } from './lib/spaceScale'
import { createTamagui, createTokens, createFont } from 'tamagui'
import { red, redDark } from '@tamagui/colors'
import { buildAllSportTamaguiThemes } from './lib/sportTamaguiTheme'
import { sportTheme } from './lib/sportTokens'

// ── NEUTRAL PRIMARY (issue #210) ──
// The primary is the sport board's neutral button face, read from
// sportTheme(): ink on the whiteboard for light, chalk on the chalkboard for
// dark. Labels on a $primary fill use $background, never $primaryText.

const LIGHT_PRIMARY = sportTheme('basketball', 'whiteboard').button.hex
const DARK_PRIMARY = sportTheme('basketball', 'chalkboard').button.hex

// ── TOKENS ──

// Spacing on a 4pt grid and three radius roles, from lib/spaceScale.ts
const customTokens = createTokens({
  ...defaultConfig.tokens,
  space: spaceTokens(),
  radius: { ...RADIUS, true: RADIUS[3] },
  color: {
    ...red,
  },
})

// ── LIGHT THEME ──

const lightTheme = {
  // Base background and surfaces
  background: '#FAFBFC', // Fresh White
  backgroundHover: '#F1F5F9',
  backgroundPress: '#E2E8F0',
  backgroundFocus: '#F1F5F9',
  backgroundStrong: '#FFFFFF',
  backgroundTransparent: 'rgba(250, 251, 252, 0)',

  // Card and surface colors
  surface: '#FFFFFF',
  surfaceHover: '#F8FAFC',
  surfaceActive: '#F1F5F9',

  color: '#0F172A', // Deep Navy - primary text
  colorHover: '#1E293B',
  colorPress: '#334155',
  colorFocus: '#0F172A',
  colorTransparent: 'rgba(15, 23, 42, 0)',

  // Muted/secondary text
  color1: '#F8FAFC',
  color2: '#F1F5F9',
  color3: '#E2E8F0',
  color4: '#CBD5E1',
  color5: '#94A3B8',
  color6: '#64748B', // Muted Slate - secondary text
  color7: '#475569',
  color8: '#334155',
  color9: '#1E293B',
  color10: '#5F6F86', // Secondary text: 4.5:1 on the background and cards
  color11: '#334155', // Strong text
  color12: '#0F172A', // Primary text

  // Neutral primary: the whiteboard button face (ink)
  primary: LIGHT_PRIMARY,
  primaryHover: LIGHT_PRIMARY,
  primaryPress: LIGHT_PRIMARY,
  primaryFocus: LIGHT_PRIMARY,
  // The face again, as in the sport themes; labels on the fill use $background
  primaryText: LIGHT_PRIMARY,

  borderColor: '#E2E8F0',
  borderColorHover: '#CBD5E1',
  borderColorPress: '#94A3B8',
  borderColorFocus: LIGHT_PRIMARY,

  placeholderColor: '#94A3B8',

  shadowColor: 'rgba(15, 23, 42, 0.08)',
  shadowColorHover: 'rgba(15, 23, 42, 0.12)',

  // Tamagui's red scale
  ...red,
}

// ── DARK THEME ──

const darkTheme = {
  // Base background and surfaces
  background: '#0F172A', // Deep Navy background
  backgroundHover: '#1E293B',
  backgroundPress: '#334155',
  backgroundFocus: '#1E293B',
  backgroundStrong: '#020617',
  backgroundTransparent: 'rgba(15, 23, 42, 0)',

  // Card and surface colors
  surface: '#1E293B', // Charcoal cards
  surfaceHover: '#334155',
  surfaceActive: '#475569',

  color: '#F8FAFC', // Light text on dark
  colorHover: '#E2E8F0',
  colorPress: '#CBD5E1',
  colorFocus: '#F8FAFC',
  colorTransparent: 'rgba(248, 250, 252, 0)',

  // Muted/secondary text
  color1: '#020617',
  color2: '#0F172A',
  color3: '#1E293B',
  color4: '#334155',
  color5: '#475569',
  color6: '#64748B',
  color7: '#94A3B8',
  color8: '#CBD5E1',
  color9: '#E2E8F0',
  color10: '#94A3B8', // Secondary text shorthand
  color11: '#CBD5E1', // Strong text
  color12: '#F8FAFC', // Primary text

  // Neutral primary: the chalkboard button face (chalk)
  primary: DARK_PRIMARY,
  primaryHover: DARK_PRIMARY,
  primaryPress: DARK_PRIMARY,
  primaryFocus: DARK_PRIMARY,
  // The face again, as in the sport themes; labels on the fill use $background
  primaryText: DARK_PRIMARY,

  borderColor: '#334155',
  borderColorHover: '#475569',
  borderColorPress: '#64748B',
  borderColorFocus: DARK_PRIMARY,

  placeholderColor: '#64748B',

  shadowColor: 'rgba(0, 0, 0, 0.3)',
  shadowColorHover: 'rgba(0, 0, 0, 0.4)',

  ...redDark,
}

// ── FONT DEFINITIONS ──

// The old headline face, Bebas Neue. New screens use displayFont (DESIGN.md)
const headingFont = createFont({
  family: 'BebasNeue',
  size: {
    1: 12,
    2: 14,
    3: 16,
    4: 18,
    5: 20,
    6: 24,
    7: 28,
    8: 32,
    9: 40,
    10: 48,
    11: 56,
    12: 64,
    13: 72,
    14: 84,
    15: 96,
    16: 128,
  },
  lineHeight: {
    1: 16,
    2: 18,
    3: 20,
    4: 22,
    5: 24,
    6: 28,
    7: 32,
    8: 36,
    9: 44,
    10: 52,
    11: 60,
    12: 68,
    13: 76,
    14: 88,
    15: 100,
    16: 132,
  },
  weight: {
    4: '400',
  },
  letterSpacing: {
    4: 0.5,
    5: 0.5,
    6: 0.5,
    7: 0.5,
    8: 0.5,
    9: 0.5,
    10: 1,
    11: 1,
    12: 1,
    13: 1,
    14: 1,
    15: 1,
    16: 1,
  },
  face: {
    400: { normal: 'BebasNeue' },
  },
})

// Display font - Barlow Condensed for the redesign's numbers and headlines.
// Each weight is its own family on device (app/_layout.tsx loads them by
// these names). Only components that ask for fontFamily="$display" use it.
const displayFont = createFont({
  family: 'BarlowCondensedBold',
  size: headingFont.size,
  lineHeight: headingFont.lineHeight,
  weight: {
    6: '600',
    7: '700',
    8: '800',
  },
  letterSpacing: {
    4: 0,
  },
  face: {
    600: { normal: 'BarlowCondensedSemiBold' },
    700: { normal: 'BarlowCondensedBold' },
    800: { normal: 'BarlowCondensedExtraBold' },
  },
})

// Body font - Plus Jakarta Sans for UI text
const bodyFont = createFont({
  family: 'PlusJakartaSans',
  size: {
    1: 11,
    2: 12,
    3: 13,
    4: 14,
    5: 16,
    6: 18,
    7: 20,
    8: 22,
    9: 26,
    10: 30,
    11: 36,
    12: 42,
    13: 50,
    14: 62,
    15: 72,
    16: 92,
  },
  lineHeight: {
    1: 16,
    2: 18,
    3: 20,
    4: 22,
    5: 24,
    6: 26,
    7: 28,
    8: 30,
    9: 34,
    10: 38,
    11: 44,
    12: 50,
    13: 58,
    14: 70,
    15: 80,
    16: 100,
  },
  weight: {
    1: '400',
    4: '400',
    5: '500',
    6: '600',
    7: '700',
  },
  letterSpacing: {
    4: 0,
    5: 0,
    6: -0.2,
    7: -0.3,
    8: -0.4,
    9: -0.5,
    10: -0.5,
    11: -0.5,
    12: -0.5,
    13: -0.5,
    14: -0.5,
    15: -0.5,
    16: -0.5,
  },
  face: {
    400: { normal: 'PlusJakartaSans' },
    500: { normal: 'PlusJakartaSansMedium' },
    600: { normal: 'PlusJakartaSansSemiBold' },
    700: { normal: 'PlusJakartaSansBold' },
  },
})

// ── FINAL CONFIG ──

const customConfig = {
  ...defaultConfig,
  tokens: customTokens,
  themes: {
    light: lightTheme,
    dark: darkTheme,
    // Sport themes: two full schemes (chalkboard and whiteboard), plus a nested
    // sub-theme per sport on each (`chalkboard_<sportKey>`, `whiteboard_<sportKey>`)
    // that overrides only `marker` and `boardSurface`.
    ...buildAllSportTamaguiThemes(darkTheme, lightTheme),
  },
  fonts: {
    ...defaultConfig.fonts,
    heading: headingFont,
    body: bodyFont,
    display: displayFont,
  },
}

export const config = createTamagui(customConfig)

export default config

export type Conf = typeof config

declare module 'tamagui' {
  interface TamaguiCustomConfig extends Conf {}
}

// ── EXPORTS FOR COMPONENTS ──

/** The light primary: the whiteboard button face (issue #210). */
export const brandPrimary = LIGHT_PRIMARY
