/**
 * Which exercises have a figure motion, by the exercise's slug (`convex/seedData.ts`) and the
 * motion's name in `assets/exercise-figure`.
 */
export const FIGURE_CLIP_BY_SLUG: Readonly<Record<string, string>> = {
  goblet_squat: 'goblet',
  reverse_lunge: 'lunge',
  romanian_deadlift: 'rdl',
  plank: 'plank',
  worlds_greatest_stretch: 'wgs',
}

/** The motion for an exercise, or null when it has none. */
export function figureClipForSlug(slug: string | null | undefined): string | null {
  if (!slug || !Object.hasOwn(FIGURE_CLIP_BY_SLUG, slug)) return null
  return FIGURE_CLIP_BY_SLUG[slug]
}

/**
 * Normalized loop phase (0..1) of the clearest teaching pose per clip: the frame held with
 * Reduce Motion on or while paused. (The figure is drawn on the athlete's board colour,
 * `sportTheme(sport, scheme).instrumentBackground`, through its palette.)
 */
export const FIGURE_KEY_PHASE: Readonly<Record<string, number>> = {
  goblet: 0,
  lunge: 0.5,
  rdl: 0.5,
  plank: 0.25,
  wgs: 0.25,
}
