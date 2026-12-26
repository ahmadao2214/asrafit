/**
 * A workout there is nothing to change in: started, locked, or moved. The same
 * rows as the workout screen, without its controls, and one line that says where
 * things stand.
 */
import { COOLDOWN_NOTE } from '../convex/intensityScaling'
import { isWarmupExercise } from './executionOrder'
import { phaseWord } from './sportScreen'
import { shownMinutes, workoutMinutes, type TimedRow } from './workoutMinutes'
import { restText, rowDose } from './workoutScreenText'
import { rowWeight, type RowWeight } from './rowWeight'
import { liftRows, type PrescribedExercise } from './workoutScreens'

export interface ReadingRow {
  id: string
  slug?: string
  name: string
  /** "2:00 rest · 185 lb". */
  line: string
  /** After the line, with its drawing: a weight they own. */
  drawn?: RowWeight
  /** "4 × 8". */
  dose: string
  spoken: string
  isDone: boolean
}

type PlannedExercise = PrescribedExercise & {
  section?: string
  notes?: string
  /** Taken out before Start. Its row keeps the plan's sets. */
  dropped?: boolean
}

const setsOf = (row: PlannedExercise) => row.scaledSets ?? row.sets
const repsOf = (row: PlannedExercise) => row.scaledReps ?? row.reps
const restOf = (row: PlannedExercise) => row.scaledRestSeconds ?? row.restSeconds ?? 0

/** Core and conditioning take their minutes as lifts do, so only the kinds that differ are told apart. */
function timedRow(row: PlannedExercise, setsLeft: number): TimedRow {
  const kind = isWarmupExercise(row) ? 'warmup' : row.notes === COOLDOWN_NOTE ? 'cooldown' : 'lift'
  return {
    kind,
    sets: setsLeft,
    reps: repsOf(row),
    restSeconds: restOf(row),
    buildUp: row.percentOf1RM !== undefined,
  }
}

/** `isOver`: finished or skipped. `sets`: how many are behind the athlete. */
export interface Progress {
  sets: number
  isOver: boolean
}

export function readingRows(
  exercises: readonly PlannedExercise[],
  progress: readonly (Progress | undefined)[] = []
): ReadingRow[] {
  const spoken = liftRows(exercises)
  return exercises.map((row, i) => {
    const sets = row.equipmentSkipped ? 0 : setsOf(row)
    const isDone = !!progress[i]?.isOver
    const weight = sets > 0 ? rowWeight(row) : null
    return {
      id: spoken[i].id,
      slug: spoken[i].slug,
      name: spoken[i].name,
      line: [sets > 1 && restText(restOf(row)), !weight?.kind && weight?.text]
        .filter(Boolean)
        .join(' · '),
      ...(weight?.kind && { drawn: weight }),
      dose: sets > 0 ? rowDose({ sets, reps: repsOf(row) }, row) : 'Skipped',
      spoken: [
        spoken[i].name,
        isDone ? 'Done' : sets > 0 ? spoken[i].prescriptionLabel : 'Skipped',
        weight?.spoken,
      ]
        .filter(Boolean)
        .join('. '),
      isDone,
    }
  })
}

/** The minutes still to do, warm-up included until something is logged. */
export function minutesLeft(
  exercises: readonly PlannedExercise[],
  progress: readonly (Progress | undefined)[],
  isWarmupDone: boolean
): number {
  const left = exercises.map((row, i) => {
    const isOver = progress[i]?.isOver || (isWarmupDone && isWarmupExercise(row))
    const sets = row.equipmentSkipped || isOver ? 0 : setsOf(row) - (progress[i]?.sets ?? 0)
    return timedRow(row, Math.max(0, sets))
  })
  return shownMinutes(workoutMinutes(left))
}

/** The warm-up's own minutes, as the row says them: "11 min". */
export const warmupText = (rows: readonly TimedRow[]) => {
  const minutes = Math.round(workoutMinutes(rows.filter((row) => row.kind === 'warmup')))
  return minutes > 0 ? `${minutes} min` : 'Skipped'
}

export const plannedWarmupText = (exercises: readonly PlannedExercise[]) =>
  warmupText(
    exercises.map((row) => timedRow(row, row.equipmentSkipped || row.dropped ? 0 : setsOf(row)))
  )

/** Why a workout in a phase that isn't open can only be read. */
export function lockedLine(minutes: number | null, phase: string, isCheckInDue: boolean): string {
  const before = phaseWord(phase === 'SPP' ? 'GPP' : 'SPP')
  const why = isCheckInDue
    ? 'Your check-in unlocks this workout'
    : `Unlocks after your ${before} phase`
  return [minutes && `${minutes} min`, why].filter(Boolean).join(' · ')
}
