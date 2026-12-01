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
 * The paper the figure is drawn on (`BG` in `renderer/figureWgsl.ts`). A surface around the
 * figure uses it, so the two read as one.
 */
export const FIGURE_PAPER = '#F7F5F0'
