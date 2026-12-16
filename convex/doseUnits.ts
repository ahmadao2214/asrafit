/**
 * What a prescription counts, and how one set of it reads. The server (the
 * duration estimate, the max calculation) and the app (set rows, the logged
 * summary, Set edit, volume and records) all read units through here, so
 * "30s each side" or "20 m" means the same thing everywhere.
 *
 * Kept apart from `parseRepsString` in intensityScaling.ts: that parser
 * serves the Low/Moderate/High scaling of sessions saved before the scaling
 * snapshot and must keep reading strings exactly as it always has.
 */

export type DoseUnit = 'reps' | 'seconds' | 'meters' | 'yards' | 'steps'

export interface ParsedDose {
  /** The first number: "8-10" is 8, as a logged set's default is. Minutes are in seconds. */
  value: number
  unit: DoseUnit
  /** "8 each side", "30s each side", "8/side", "10 each": the count is per side. */
  perSide: boolean
}

const PER_SIDE = /\b(each|per)\b|\/\s*(side|leg|arm)\b/i

/** Reads a prescription such as "8", "8-10 each", "30s each side", "1 min", "20 m", "20 yards", "16 steps". Null for "AMRAP" or nothing countable. */
export function parseDose(reps: string): ParsedDose | null {
  const text = reps.trim().toLowerCase()
  const match = text.match(/^(\d+(?:\.\d+)?)/)
  if (!match) return null
  const value = parseFloat(match[1])
  const rest = text
    .slice(match[1].length)
    .replace(/^\s*-\s*\d+(?:\.\d+)?/, '')
    .trim()
  const perSide = PER_SIDE.test(rest)
  if (/^min(ute)?s?\b/.test(rest)) return { value: value * 60, unit: 'seconds', perSide }
  if (/^(s|secs?|seconds?)\b/.test(rest)) return { value, unit: 'seconds', perSide }
  if (/^(m|meters?|metres?)\b/.test(rest)) return { value, unit: 'meters', perSide }
  if (/^(yd|yds|yards?)\b/.test(rest)) return { value, unit: 'yards', perSide }
  if (/^steps?\b/.test(rest)) return { value, unit: 'steps', perSide }
  return { value, unit: 'reps', perSide }
}

/**
 * True when a set of this prescription is counted in repetitions, so its
 * count may multiply a load (volume, estimated max, records). Seconds,
 * distances and steps never do. "8 each side" counts reps: the logged count
 * is one side's, as it always has been.
 */
export function countsReps(reps: string): boolean {
  return (parseDose(reps)?.unit ?? 'reps') === 'reps'
}

/** The word for what a set counts, as Set edit names its stepper: "reps", "seconds each side", "meters". */
export function countWord(reps: string): string {
  const parsed = parseDose(reps)
  const unit = parsed?.unit ?? 'reps'
  return parsed?.perSide ? `${unit} each side` : unit
}

/**
 * One set's count with its unit: "6 reps", "1 rep", "8 each side", "30s",
 * "30s each side", "20 m", "20 yards", "16 steps". Without the side, a list of
 * counts can say "each side" once.
 */
export function formatSetCount(count: number | string, reps: string, withSide = true): string {
  const parsed = parseDose(reps)
  const side = withSide && parsed?.perSide ? ' each side' : ''
  switch (parsed?.unit) {
    case 'seconds':
      return `${count}s${side}`
    case 'meters':
      return `${count} m${side}`
    case 'yards':
      return `${count} yards${side}`
    case 'steps':
      return `${count} steps${side}`
    default:
      if (side) return `${count}${side}`
      return `${count} ${String(count).trim() === '1' ? 'rep' : 'reps'}`
  }
}

/** "8 reps", or the prescription as written when it carries its own unit ("30s each side", "20 m", "8 each side"). */
export function formatPrescribedCount(reps: string): string {
  const parsed = parseDose(reps)
  return parsed && parsed.unit === 'reps' && !parsed.perSide ? `${reps} reps` : reps
}

/** Work seconds for one rep, meter, yard and step in the duration estimate. */
const WORK_SECONDS: Record<DoseUnit, number> = {
  reps: 3,
  seconds: 1,
  meters: 1,
  yards: 1,
  steps: 1.5,
}

/** Seconds one set of the prescription takes. Per-side work counts both sides. */
export function workSecondsPerSet(reps: string): number {
  const parsed = parseDose(reps) ?? { value: 10, unit: 'reps' as const, perSide: false }
  return parsed.value * WORK_SECONDS[parsed.unit] * (parsed.perSide ? 2 : 1)
}

/**
 * A working load from a one-rep max: the percentage of it, rounded down to
 * the nearest 5 lb plate jump. The workout's target load and Training
 * Science's worked example both use it.
 */
export function workingLoad(oneRepMax: number, percent: number): number {
  return Math.floor((oneRepMax * percent) / 100 / 5) * 5
}
