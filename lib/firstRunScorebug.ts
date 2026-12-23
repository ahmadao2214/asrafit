import { boardSpecFor } from './sportBoards'
import type { EquipmentPreset } from './trainingEquipment'
import { type SportSlug } from './sportTokens'

const LAST_TWO_WEEKS_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

const SHORT_SPORT_LABELS: Partial<Record<SportSlug, string>> = {
  'track-sprints-jumps': 'TRACK',
  'track-distance': 'TRACK',
  'cross-country': 'XC',
  'field-hockey': 'F. HOCKEY',
  'ice-hockey': 'HOCKEY',
  'ultimate-frisbee': 'ULTIMATE',
  'martial-arts': 'MARTIAL',
  'general-fitness': 'FITNESS',
  cheerleading: 'CHEER',
  weightlifting: 'LIFTING',
}

export function shortSportName(slug: SportSlug): string {
  return SHORT_SPORT_LABELS[slug] ?? boardSpecFor(slug).name.toUpperCase()
}

export function seasonCellLabel(slug: SportSlug): string {
  if (slug === 'general-fitness') return 'FINISH'
  const firstEvent = boardSpecFor(slug).firstEvent
  return firstEvent.replace(/^First\s+/i, '1ST ').toUpperCase()
}

export interface Countdown {
  count: number
  unit: 'day' | 'week'
}

/** How long until a date: days over the last two weeks, else whole weeks. Never less than a day. */
export function countdownTo(date: string, now: Date): Countdown {
  const [y, m, d] = date.split('-').map(Number)
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.max(1, Math.round((Date.UTC(y, m - 1, d) - today) / DAY_MS))
  return days <= LAST_TWO_WEEKS_DAYS
    ? { count: days, unit: 'day' }
    : { count: Math.round(days / 7), unit: 'week' }
}

/** "12 WKS", "9 DAYS", "OPEN" with no set season, or a dash before an answer. */
export function seasonCellValue(seasonStart: string | null | undefined, now: Date): string {
  if (seasonStart === null) return 'OPEN'
  if (!seasonStart || !/^\d{4}-\d{2}-\d{2}$/.test(seasonStart)) return '—'
  const { count, unit } = countdownTo(seasonStart, now)
  return `${count} ${unit === 'day' ? 'DAY' : 'WK'}${count === 1 ? '' : 'S'}`
}

const GEAR_CELL: Record<EquipmentPreset, string> = {
  gym: 'GYM',
  home: 'SOME',
  bodyweight: 'NONE',
}

/** The GEAR cell, once the athlete has a choice. */
export function gearCellValue(preset: EquipmentPreset | null | undefined): string {
  return preset ? GEAR_CELL[preset] : '—'
}
