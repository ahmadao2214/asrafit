/**
 * A dosed workout in the shape the workout screen works on (lib/workoutFit.ts,
 * lib/workoutDraft.ts), and the exercises that may join it. The phone and the
 * server both get their rows from here.
 */
import type { Doc } from './_generated/dataModel'
import { byUse, familyOf } from './exerciseFamilies'
import { exerciseDose } from './doses'
import { missingGear } from './equipmentCatalog'
import { allowsAdvanced, restricted } from './exerciseSelection'
import {
  COOLDOWN_NOTE,
  isWarmupRow,
  needsFullRest,
  type DoseProfile,
  type PrescribedFields,
} from './intensityScaling'
import { movementPatternOf } from './movementPatterns'
import type { SkillLevel } from './programShape'
import type { EquipmentSetup } from '../lib/trainingEquipment'
import type { Choice, PlacedRow } from '../lib/workoutDraft'
import {
  isTeen,
  mostSets,
  mostSetsInDay,
  trainingSets,
  type FitAthlete,
  type Movement,
  type Side,
} from '../lib/workoutFit'
import type { RowKind } from '../lib/workoutMinutes'

type Exercise = Pick<Doc<'exercises'>, 'slug' | 'name' | 'tags' | 'equipment' | 'difficulty'>
type Dose = Pick<
  PrescribedFields,
  'scaledSets' | 'scaledReps' | 'scaledRestSeconds' | 'percentOf1RM'
>
type RowPlace = { section?: string; notes?: string; warmupPhase?: string }

function sideOf(slug: string): Side {
  const pattern = movementPatternOf(slug) ?? 'mobility'
  switch (pattern) {
    case 'horizontal_push':
    case 'vertical_push':
      return 'push'
    case 'horizontal_pull':
    case 'vertical_pull':
      return 'pull'
    default:
      return pattern
  }
}

function kindOf(slug: string, place: RowPlace): RowKind {
  if (isWarmupRow(place)) return 'warmup'
  if (place.notes === COOLDOWN_NOTE) return 'cooldown'
  switch (movementPatternOf(slug)) {
    case 'core':
    case 'rotation':
      return 'core'
    case 'conditioning':
      return 'conditioning'
    default:
      return 'lift'
  }
}

export function movementOf(exercise: Exercise, dose: Dose, place: RowPlace = {}): Movement {
  const { slug, name } = exercise
  return {
    slug,
    name,
    kind: kindOf(slug, place),
    side: sideOf(slug),
    family: familyOf(slug),
    sets: dose.scaledSets,
    reps: dose.scaledReps,
    restSeconds: dose.scaledRestSeconds,
    buildUp: dose.percentOf1RM !== undefined,
    longRest: needsFullRest(exercise),
  }
}

/** A plan row's id: the plan's own exercise. A warm-up drill can be a lift later in the same day. */
export const planRowId = (sourceSlug: string, place: RowPlace) =>
  isWarmupRow(place) ? `warmup:${sourceSlug}` : sourceSlug

type DosedRow = RowPlace & Dose & { exercise?: Exercise }

/**
 * `own`: the same row as the plan has it, before anything was swapped for equipment.
 * `was`: what stood here before the athlete's own weights changed it.
 */
export function placedRowOf(
  row: DosedRow,
  own: DosedRow,
  sourceSlug: string,
  was?: DosedRow
): PlacedRow {
  if (!row.exercise || !own.exercise) throw new Error('This workout is missing an exercise')
  return {
    ...movementOf(row.exercise, row, row),
    id: planRowId(sourceSlug, row),
    drill: row.warmupPhase,
    own: movementOf(own.exercise, own, own),
    ...(was?.exercise &&
      was.exercise.slug !== own.exercise.slug && { was: movementOf(was.exercise, was, was) }),
  }
}

/** The dose an exercise gets when the athlete adds it or swaps it in. */
export const choiceDose = (
  exercise: Doc<'exercises'>,
  profile: DoseProfile,
  oneRepMax?: number
): PrescribedFields =>
  exerciseDose({
    row: { sets: 3, reps: '8', restSeconds: 60, section: 'main' },
    exercise,
    profile,
    oneRepMax,
  })

/** Whether the athlete's level allows this exercise as main work. */
function isAllowed(
  exercise: Exercise,
  who: { skillLevel: SkillLevel; yearsOfExperience: number }
): boolean {
  const pattern = movementPatternOf(exercise.slug)
  if (!pattern || pattern === 'mobility') return false
  return allowsAdvanced(who, who.skillLevel) || !restricted(exercise)
}

/**
 * Every exercise the athlete's level allows, at their own dose, most used first.
 * `cantLoad`: those with no weight they own light enough. They can be picked by hand.
 */
export function choicesFor(
  library: readonly Doc<'exercises'>[],
  profile: DoseProfile & { skillLevel: SkillLevel },
  setup: EquipmentSetup,
  cantLoad: ReadonlySet<string> = new Set()
): Choice[] {
  return library
    .filter((exercise) => isAllowed(exercise, profile))
    .sort((a, b) => byUse(a.slug, b.slug))
    .map((exercise) => ({
      ...movementOf(exercise, choiceDose(exercise, profile)),
      needs: missingGear(exercise, setup),
      // A first plan is given beginner exercises only
      recommended:
        !cantLoad.has(exercise.slug) &&
        (profile.skillLevel !== 'Novice' || exercise.difficulty === 'beginner'),
    }))
}

type SetRow = RowPlace & {
  exercise?: Pick<Exercise, 'slug'>
  scaledSets?: number
  sets: number
  plannedSets?: number
  joined?: boolean
  dropped?: boolean
}

/**
 * How many sets a started workout can still take by hand: the most of each
 * row, and what the day has left past the rows' own sets. Only 14–17 have a
 * limit for the day.
 */
export function setLimits(athlete: FitAthlete, rows: readonly SetRow[]) {
  const counted = rows.map((row) => {
    const sets = row.scaledSets ?? row.sets
    return {
      kind: kindOf(row.exercise?.slug ?? '', row),
      sets,
      planned: row.plannedSets ?? sets,
      isPlans: !row.joined,
      isIn: !row.dropped,
    }
  })
  const plan = counted.flatMap(({ kind, planned, isPlans }) =>
    isPlans ? [{ kind, sets: planned }] : []
  )
  return {
    mostSets: counted.map(({ sets, planned }) => Math.max(mostSets(athlete), sets, planned)),
    roomInDay: isTeen(athlete)
      ? Math.max(0, mostSetsInDay(plan, athlete) - trainingSets(counted.filter((row) => row.isIn)))
      : null,
  }
}
