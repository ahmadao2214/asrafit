import type { Phase } from '../types'
import { phaseMarker, resolveSportSlug, sportTheme, type Scheme, type Sport } from './sportTokens'

/** The inks a season is drawn with, for one sport and scheme: History's strip and Program's month. */
export function phaseInks(sport: Sport | string, scheme: Scheme) {
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  return {
    board: theme.boardSurface.hex,
    words: scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex,
    phase: (phase: Phase) => phaseMarker(slug, scheme, phase).hex,
  }
}
