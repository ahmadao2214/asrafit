import { SPORT_BALLS, SPORT_MARKS, type SportMarkLayer } from '../../../lib/sportMarks'
import { knownSportSlug, type SportSlug } from '../../../lib/sportTokens'

/** The space the whole picture is drawn in. The ball or gear keeps its own 100-unit grid. */
export const ART_WIDTH = 320
export const ART_HEIGHT = 225

export interface GearArt {
  layers: readonly SportMarkLayer[]
  /** Where the middle of the 100-unit grid sits in the picture. */
  x: number
  y: number
  scale: number
  /** Degrees the drawing is turned. */
  turn: number
  /** A round ball: it takes a line of light at the upper left. */
  round: boolean
}

const ROUND: ReadonlySet<SportSlug> = new Set([
  'basketball',
  'soccer',
  'baseball',
  'softball',
  'volleyball',
  'tennis',
  'pickleball',
  'field-hockey',
  'cricket',
  'golf',
])

/**
 * Drawn for this picture: the sport's icon is a place or a scene, or it has parts too
 * thin or open to stand alone at this size.
 */
const OWN_LAYERS: Readonly<Partial<Record<SportSlug, readonly SportMarkLayer[]>>> = {
  // The icon's stick and ball: a lacrosse ball alone is plain, and could be any sport's
  lacrosse: SPORT_MARKS.lacrosse,
  // Goggles, with their strap behind
  swimming: [
    { kind: 'body', d: 'M8 55C10 14 90 14 92 55L85.5 57C84 23 16 23 14.5 57Z' },
    { kind: 'body', d: 'M42 57Q50 49 58 57V63Q50 56 42 63Z' },
    {
      kind: 'body',
      d: 'M12 46Q26 40 40 46Q47 50 46 60Q44 75 28 76Q9 76 6 60Q5 50 12 46Z',
    },
    {
      kind: 'body',
      d: 'M88 46Q74 40 60 46Q53 50 54 60Q56 75 72 76Q91 76 94 60Q95 50 88 46Z',
    },
    {
      kind: 'seam',
      d: 'M15 50.5Q26 46 37 50.5Q41.5 53 41 60Q39.5 70.5 28 71Q13 71 11 60Q10.5 53 15 50.5ZM85 50.5Q74 46 63 50.5Q58.5 53 59 60Q60.5 70.5 72 71Q87 71 89 60Q89.5 53 85 50.5Z',
    },
    { kind: 'seam', d: 'M17.5 61Q17.5 55.5 23 54.5M65.5 61Q65.5 55.5 71 54.5', fine: true },
  ],
  // Headgear: two straps over the head, one under the chin, an ear guard each side
  wrestling: [
    { kind: 'body', d: 'M23 46C27 24 73 24 77 46L71.5 48C67 32 33 32 28.5 48Z' },
    { kind: 'body', d: 'M12 46C12 -6 88 -6 88 46L81.5 46C81 4 19 4 18.5 46Z' },
    { kind: 'body', d: 'M17 66C22 84 32 90 40 92L42 86.5C34 84 27 78 23 64Z' },
    { kind: 'body', d: 'M83 66C78 84 68 90 60 92L58 86.5C66 84 73 78 77 64Z' },
    { kind: 'body', d: 'M37 86Q50 82 63 86Q66 90 62 95Q50 101 38 95Q34 90 37 86Z' },
    { kind: 'body', d: 'M18 38Q36 37 36.5 55Q36 74 20 74.5Q4 74 3.5 57Q4 39.5 18 38Z' },
    { kind: 'body', d: 'M82 38Q64 37 63.5 55Q64 74 80 74.5Q96 74 96.5 57Q96 39.5 82 38Z' },
    // The holes to hear through
    {
      kind: 'patch',
      d: 'M16.2 56.5A3.4 3.4 0 1 0 23 56.5A3.4 3.4 0 1 0 16.2 56.5ZM25.7 61.3A1.7 1.7 0 1 0 29.1 61.3A1.7 1.7 0 1 0 25.7 61.3ZM17.9 66.1A1.7 1.7 0 1 0 21.3 66.1A1.7 1.7 0 1 0 17.9 66.1ZM10.1 61.3A1.7 1.7 0 1 0 13.5 61.3A1.7 1.7 0 1 0 10.1 61.3ZM10.1 51.7A1.7 1.7 0 1 0 13.5 51.7A1.7 1.7 0 1 0 10.1 51.7ZM17.9 46.9A1.7 1.7 0 1 0 21.3 46.9A1.7 1.7 0 1 0 17.9 46.9ZM25.7 51.7A1.7 1.7 0 1 0 29.1 51.7A1.7 1.7 0 1 0 25.7 51.7ZM77 56.5A3.4 3.4 0 1 0 83.8 56.5A3.4 3.4 0 1 0 77 56.5ZM86.5 61.3A1.7 1.7 0 1 0 89.9 61.3A1.7 1.7 0 1 0 86.5 61.3ZM78.7 66.1A1.7 1.7 0 1 0 82.1 66.1A1.7 1.7 0 1 0 78.7 66.1ZM70.9 61.3A1.7 1.7 0 1 0 74.3 61.3A1.7 1.7 0 1 0 70.9 61.3ZM70.9 51.7A1.7 1.7 0 1 0 74.3 51.7A1.7 1.7 0 1 0 70.9 51.7ZM78.7 46.9A1.7 1.7 0 1 0 82.1 46.9A1.7 1.7 0 1 0 78.7 46.9ZM86.5 51.7A1.7 1.7 0 1 0 89.9 51.7A1.7 1.7 0 1 0 86.5 51.7Z',
    },
  ],
  // A tied belt
  'martial-arts': [
    { kind: 'body', d: 'M6.1 45.3L91.5 34.8L93 47.7L7.7 58.2Z' },
    { kind: 'seam', d: 'M9.9 51.4L38.7 47.9M60.5 45.2L89.3 41.7', fine: true, dash: [2.2, 2] },
    { kind: 'body', d: 'M44.7 55.7L52.7 55.7L39.7 89.5L29.2 85.8Z' },
    { kind: 'body', d: 'M48.7 56.2L56.6 54.2L78.8 79.7L69.5 85.9Z' },
    { kind: 'patch', d: 'M32.7 77.3L42.7 81.1L39.7 89.5L29.2 85.8Z' },
    { kind: 'body', d: 'M39.5 38.2L57.3 36L59.7 54.9L41.8 57.1Z' },
  ],
  // The icon's rings, hung from a bar
  gymnastics: [
    { kind: 'body', d: 'M12 4H88V9H12Z' },
    ...SPORT_MARKS.gymnastics.map((layer) =>
      layer.kind === 'ink' ? { ...layer, d: layer.d.replace('4V', '9V') } : layer
    ),
  ],
  // The icon's plates, on a bar with some thickness
  weightlifting: [
    { kind: 'body', d: 'M4.6 57.8L94.6 38.6L95.4 42.2L5.4 61.4Z' },
    ...SPORT_MARKS.weightlifting.filter((layer) => layer.kind !== 'ink'),
  ],
  // The rim under the disc is filled, so the picture doesn't show through it
  'ultimate-frisbee': SPORT_MARKS['ultimate-frisbee'].map((layer) =>
    layer.kind === 'ink' ? { ...layer, kind: 'body' } : layer
  ),
}

/** Gear as wide as the grid is set clear of the path on its left and the cross on its right. */
const PLACE: Readonly<Partial<Record<SportSlug, Partial<GearArt>>>> = {
  'track-sprints-jumps': { x: 188, scale: 1.45 },
  swimming: { x: 187, y: 124, scale: 1.4, turn: -8 },
  wrestling: { x: 187, y: 118, scale: 1.36, turn: -6 },
  'martial-arts': { x: 188, y: 110, scale: 1.42 },
  gymnastics: { x: 185, y: 121, scale: 1.4 },
  cheerleading: { x: 188, y: 120, scale: 1.36 },
  weightlifting: { x: 188, scale: 1.45 },
  'general-fitness': { y: 113, scale: 1.72 },
}

/**
 * The ball or gear for a sport. A sport the app doesn't know gets General Fitness's
 * kettlebell, never another sport's ball.
 */
export function gearArt(sport: string): GearArt {
  const slug = knownSportSlug(sport) ?? 'general-fitness'
  const round = ROUND.has(slug)
  return {
    layers: OWN_LAYERS[slug] ?? SPORT_BALLS[slug] ?? SPORT_MARKS[slug],
    x: 184,
    y: 116,
    scale: round ? 1.72 : 1.55,
    turn: round ? -21 : 0,
    round,
    ...PLACE[slug],
  }
}

/** One size of halftone dot, as a path of points to stroke with a round cap. */
export interface DotRow {
  size: number
  d: string
}

const DOT_GAP = 4
/** The dotted patch runs from its upper left to this line, where the dots have shrunk away. */
const FADE_FROM: readonly [number, number] = [87, 177]
const FADE_TO: readonly [number, number] = [228, 44]
/** How far from that line the dots are full size. */
const FADE = 36

/** The outer edge of the patch: down its left side as a curve, then along the top. */
function insidePatch(x: number, y: number): boolean {
  // Quadratic from (70, 143) past (56, 43) to (154, 14), then straight to FADE_TO
  if (x > 154) return y > 14 + ((x - 154) * 30) / 74
  if (y > 143) return x > 70 + (y - 143) / 2
  for (let t = 0; t <= 1; t += 0.02) {
    const m = 1 - t
    const edgeY = m * m * 143 + 2 * m * t * 43 + t * t * 14
    if (edgeY <= y) return x > m * m * 70 + 2 * m * t * 56 + t * t * 154
  }
  return false
}

function halftone(): readonly DotRow[] {
  const sizes = [0.7, 1.2, 1.72]
  const rows = sizes.map(() => '')
  const [x0, y0] = FADE_FROM
  const [x1, y1] = FADE_TO
  const length = Math.hypot(x1 - x0, y1 - y0)
  for (let y = 2; y < 178; y += DOT_GAP) {
    for (let x = 58; x < 228; x += DOT_GAP) {
      const fromLine = ((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / length
      if (fromLine <= 0 || !insidePatch(x, y)) continue
      const size = Math.min(sizes.length - 1, Math.floor((fromLine / FADE) * sizes.length))
      // A line this short is a dot under a round cap; Android skips one with no length at all
      rows[size] += `M${x} ${y}h.01`
    }
  }
  return sizes.map((size, i) => ({ size, d: rows[i] }))
}

/** The dots behind the ball. The same for every sport, so they are worked out once. */
export const HALFTONE: readonly DotRow[] = halftone()
