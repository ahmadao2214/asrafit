import { sportSchemeFor } from '../lib/sportScreen'
import type { SportThemeName } from '../lib/sportTamaguiTheme'
import { useAppColorScheme } from './useAppearancePreference'

/** The basketball sport theme for the app's scheme: dark → chalkboard, light → whiteboard. */
export function useSportScheme(): SportThemeName {
  return sportSchemeFor(useAppColorScheme())
}
