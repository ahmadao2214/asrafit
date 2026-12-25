/** A core-lift one-rep max as the record screens show it (slugs from CORE_LIFT_SLUGS in convex/userMaxes.ts). */
export interface CoreMax {
  slug: 'back_squat' | 'bench_press' | 'trap_bar_deadlift'
  name: string
  /** Pounds. */
  value: number
}

/** Sample maxes: Profile's default props, its skeleton's measurements, and tests. */
export const SAMPLE_MAXES: readonly CoreMax[] = [
  { slug: 'back_squat', name: 'Back squat', value: 135 },
  { slug: 'bench_press', name: 'Bench press', value: 145 },
  { slug: 'trap_bar_deadlift', name: 'Trap bar deadlift', value: 235 },
]

/** The page's side padding on each side ($4). */
const PAGE_GUTTER = 16

/** A 1RM above this is rejected, matching convex/userMaxes.ts. */
export const MAX_POUNDS = 2000

export function formatPounds(value: number): string {
  return `${value} lb`
}

/**
 * The characters a max field keeps: up to four digits, then one decimal place.
 * A decimal point stays while the athlete is still typing it. A comma is one
 * too: in many regions the decimal pad has no point.
 */
export function sanitizePoundsDraft(raw: string): string {
  let out = ''
  let digits = 0
  let seenDot = false
  let decimals = 0
  for (const ch of raw.replace(/,/g, '.')) {
    if (ch >= '0' && ch <= '9') {
      if (!seenDot) {
        if (digits >= 4) continue
        digits += 1
      } else if (decimals >= 1) {
        continue
      } else {
        decimals += 1
      }
      out += ch
    } else if (ch === '.' && !seenDot && digits > 0) {
      seenDot = true
      out += ch
    }
  }
  return out
}

/** Parses a typed max. Returns null when the field is empty. */
export function parsePounds(raw: string): number | null {
  const draft = sanitizePoundsDraft(raw)
  if (!draft || draft === '.') return null
  const value = Number(draft.endsWith('.') ? draft.slice(0, -1) : draft)
  return Number.isFinite(value) ? value : null
}

/** A 1RM the app will save: positive, and not above the existing cap. */
export function isSavableMax(value: number | null): value is number {
  return value !== null && value > 0 && value <= MAX_POUNDS
}

/** The space inside Profile's maxes card before it has been measured: the window less gutters and borders. */
export function maxesCardWidth(windowWidth: number): number {
  return windowWidth - PAGE_GUTTER * 2 - 2
}

/**
 * Whether the three maxes fit side by side as tiles in a card this wide, at
 * this text size. An estimate from Plus Jakarta Sans's average glyph widths,
 * on the generous side: each tile must hold "+ Add max" or its value and "lb"
 * on one line, its lift name's longest word, and the name in two lines. When
 * any of them would not, Profile lists the maxes one per row instead, so no
 * word breaks mid-word.
 */
export function maxTilesFit(
  maxes: readonly { name: string; value: number | null }[],
  { innerWidth, fontScale }: { innerWidth: number; fontScale: number }
): boolean {
  // The caps (MAX_FONT_SCALE): Body and Caption 1.5, Title 1.35
  const running = Math.min(Math.max(fontScale, 1), 1.5)
  const heading = Math.min(Math.max(fontScale, 1), 1.35)
  // A little wide on purpose: a wrong guess should stack early, never overflow
  const letter = (size: number) => size * 0.62
  const digit = (size: number) => size * 0.64
  // `innerWidth` is the space between the card's borders; 12pt padding each side of a tile
  const inner = innerWidth / 3 - 24
  return maxes.every((max) => {
    const value =
      max.value === null
        ? 16 + 2 + 'Add max'.length * letter(16 * running)
        : String(max.value).length * digit(24 * heading) + 4 + 'lb'.length * letter(12 * running)
    const longestWord = Math.max(...max.name.split(/\s+/).map((word) => word.length))
    const name = letter(12 * running)
    return (
      value <= inner &&
      longestWord * name <= inner &&
      // Two lines, with some room lost to where the lines break
      max.name.length * name <= inner * 2 * 0.85
    )
  })
}
