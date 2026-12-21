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

export function seasonCellValue(
  seasonStart: string | null | undefined,
  step: number,
  now: Date
): string {
  if (typeof seasonStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(seasonStart)) {
    const [y, m, d] = seasonStart.split('-').map(Number)
    const targetUtc = Date.UTC(y, m - 1, d)
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
    const days = Math.max(1, Math.round((targetUtc - todayUtc) / DAY_MS))
    if (days <= LAST_TWO_WEEKS_DAYS) return `${days} ${days === 1 ? 'DAY' : 'DAYS'}`
    const weeks = Math.max(1, Math.round(days / 7))
    return `${weeks} ${weeks === 1 ? 'WK' : 'WKS'}`
  }
  if (seasonStart === null && step >= 2) return 'OPEN'
  return '—'
}

const GEAR_CELL: Record<EquipmentPreset, string> = { gym: 'GYM', home: 'SOME', bodyweight: 'NONE' }

/** The GEAR cell: the equipment choice once the athlete reaches that step. */
export function gearCellValue(preset: EquipmentPreset | null | undefined, step: number): string {
  return preset && step >= 4 ? GEAR_CELL[preset] : '—'
}
