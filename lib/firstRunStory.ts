/**
 * First Run rules the redesigned screens share: the week in Monday-first
 * order, the days summary, the season calendar's month grid, the plain-English
 * phases, and helpers the Program tab still uses. Pure functions only.
 */
import type { Phase } from '../types'

/** Mixes `color` over `base`: `amount` 0 is `base`, 1 is `color`. Hex in, hex out. */
export function mixHex(color: string, base: string, amount: number): string {
  const parse = (hex: string) => {
    const h = hex.replace('#', '')
    const full =
      h.length === 3
        ? h
            .split('')
            .map((c) => c + c)
            .join('')
        : h
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
  }
  const a = parse(color)
  const b = parse(base)
  const k = Math.min(1, Math.max(0, amount))
  return (
    '#' +
    a
      .map((v, i) => Math.round(b[i] + (v - b[i]) * k))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  )
}

// ─── Categories ─────────────────────────────────────────────────────────────

export type CategoryId = 1 | 2 | 3 | 4

// ─── Days ───────────────────────────────────────────────────────────────────

/** A sport's day-tile choreography (`lib/dayFill.ts`). */
export type MovementFamily = 'roll' | 'bounce' | 'water'

/** Monday first, as athletes plan their week. Index 0 = Sunday. */
export const WEEK_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0]
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const DAY_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

/** "3 sessions a week" and "Mon / Wed / Fri". */
export function daysSummary(days: readonly number[]): { count: string; list: string } {
  const on = WEEK_ORDER.filter((d) => days.includes(d))
  return {
    count: `${on.length} ${on.length === 1 ? 'session' : 'sessions'} a week`,
    list: on.length ? on.map((d) => DAY_SHORT[d]).join(' / ') : 'Pick at least one day',
  }
}

// ─── Season ─────────────────────────────────────────────────────────────────

export interface CalendarCell {
  day: number
  iso: string
  /** Today or earlier: not a first game. */
  disabled: boolean
}

/** A month as rows of seven, Sunday first, with null padding. */
export function monthGrid(year: number, month: number, now: Date): (CalendarCell | null)[] {
  const first = new Date(year, month, 1).getDay()
  const count = new Date(year, month + 1, 0).getDate()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const cells: (CalendarCell | null)[] = Array.from({ length: first }, () => null)
  for (let d = 1; d <= count; d++) {
    const date = new Date(year, month, d)
    const mm = String(month + 1).padStart(2, '0')
    const dd = String(d).padStart(2, '0')
    cells.push({ day: d, iso: `${year}-${mm}-${dd}`, disabled: date.getTime() <= today })
  }
  while (cells.length % 7) cells.push(null)
  return cells
}

// ─── Plan ───────────────────────────────────────────────────────────────────

export interface StoryPhase {
  phase: Phase
  label: string
}

export const STORY_PHASES: readonly StoryPhase[] = [
  { phase: 'GPP', label: 'Build the base' },
  { phase: 'SPP', label: 'Train for your sport' },
  { phase: 'SSP', label: 'Sharpen for the season' },
]

/** "Lower Body A - Foundation" → "Lower Body A". */
export function workoutShortName(name: string): string {
  return name.split(' - ')[0].trim()
}

// ─── Program header ─────────────────────────────────────────────────────────
// Kept from the old First Run plan band, which the Program tab's header still
// matches. They move with that header when the Program slice replaces it.

/** The phase bar's height in the Program tab's header. */
export const PHASE_BAR_HEIGHT = 60

/** "weeks 1 to 4", or "week 1" for a one-week phase, for a phase segment read aloud. */
export function spokenWeeks(index: number, weeksPerPhase: number): string {
  const from = index * weeksPerPhase + 1
  const to = (index + 1) * weeksPerPhase
  return from === to ? `week ${from}` : `weeks ${from} to ${to}`
}

/** The header band's height below the safe area. */
export const BAND_BELOW_INSET = 190

export function bandHeight(insetTop: number): number {
  return insetTop + BAND_BELOW_INSET
}
