import { useCallback, useMemo, useRef, useState } from 'react'
import { WARMUP_PHASES } from '../convex/warmupSequences'
import type { SectionedExercise } from '../lib/executionOrder'
import { warmupExercises } from '../lib/workoutExecution'
import { warmupSummary } from '../lib/workoutMeta'
import { workoutMinutes } from '../lib/workoutMinutes'
import type { LiftRow, PrescribedExercise } from '../lib/workoutScreens'

/** A template exercise as the warm-up reads it. */
export interface WarmupSource<TId extends string = string> extends SectionedExercise {
  exerciseId: TId
  equipmentSkipped?: boolean
  sets: number
  reps: string
  restSeconds: number
  orderIndex: number
  warmupPhase?: string
  exercise?: { name?: string; slug?: string } | null
}

export interface WarmupStep<TId extends string = string> {
  exerciseId: TId
  /** Names the exercise's picture. */
  slug?: string
  name: string
  sets: number
  reps: string
  restSeconds: number
  warmupPhase?: string
  section: 'warmup'
  orderIndex: number
}

/** A run of warm-up steps the athlete ticks off as one. */
export interface WarmupPhaseGroup<TId extends string = string> {
  /** The phase slug, or '' for steps that carry none. */
  key: string
  /** The phase name only (no caption). */
  label: string
  /** Each step with its index in the full warm-up. */
  steps: { step: WarmupStep<TId>; index: number }[]
}

/** Steps with no phase (older templates) still get a phase to tick. */
export const UNPHASED_LABEL = 'Prep'

/** The phase's name from the warm-up config, or its slug in sentence case. */
export function warmupPhaseLabel(phase: string | undefined): string {
  if (!phase) return UNPHASED_LABEL
  const config = WARMUP_PHASES.find((entry) => entry.phase === phase)
  if (config) return config.label
  const words = phase.replace(/[_-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : UNPHASED_LABEL
}

/**
 * Groups steps by warm-up phase, in the order each phase first appears.
 * Steps without a phase share one group.
 */
export function groupWarmupPhases<TId extends string>(
  steps: readonly WarmupStep<TId>[]
): WarmupPhaseGroup<TId>[] {
  const groups: WarmupPhaseGroup<TId>[] = []
  const byKey = new Map<string, WarmupPhaseGroup<TId>>()
  steps.forEach((step, index) => {
    const key = step.warmupPhase ?? ''
    let group = byKey.get(key)
    if (!group) {
      group = { key, label: warmupPhaseLabel(key), steps: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.steps.push({ step, index })
  })
  return groups
}

/** A warm-up's minutes by the formula every workout's time uses, so its row and its sheet agree. */
const minutesOf = (steps: readonly Pick<WarmupStep, 'sets' | 'reps' | 'restSeconds'>[]) =>
  Math.round(
    workoutMinutes(
      steps.map(({ sets, reps, restSeconds }) => ({
        kind: 'warmup',
        sets,
        reps,
        restSeconds,
        buildUp: false,
      }))
    )
  )

/** The warm-up steps of a template, with their names, and how long they take. */
export function warmupStepsOf<TId extends string>(
  templateExercises: readonly WarmupSource<TId>[]
): { steps: WarmupStep<TId>[]; minutes: number } {
  const steps = warmupExercises(templateExercises)
    .filter((row) => !row.equipmentSkipped)
    .map((exercise): WarmupStep<TId> => ({
      exerciseId: exercise.exerciseId,
      slug: exercise.exercise?.slug,
      name: exercise.exercise?.name ?? 'Exercise',
      sets: exercise.sets,
      reps: exercise.reps,
      restSeconds: exercise.restSeconds,
      warmupPhase: exercise.warmupPhase,
      section: 'warmup',
      orderIndex: exercise.orderIndex,
    }))
  return { steps, minutes: minutesOf(steps) }
}

/**
 * A warm-up step's prescription as the athlete reads it: "30s", "8/side",
 * "20m", or "2 × 10". Warm-up steps keep the template's own sets and reps
 * (intensity scaling is for the lifts), so the sheet and the warm-up screen
 * read the same line.
 */
export function warmupStepPrescription(step: Pick<WarmupStep, 'sets' | 'reps'>): string {
  if (step.sets > 1) return `${step.sets} × ${step.reps}`
  return step.reps
}

/** The warm-up as its read-only sheet shows it (the workout screen and Today). */
export interface WarmupSheetContent {
  /** "~8 min · 9 exercises" */
  summary: string
  steps: LiftRow[]
}

/**
 * The warm-up sheet's content from a template's exercises, or null when the
 * workout has no warm-up. A warm-up step has no load to pick, so its rows
 * carry no note.
 */
export function warmupSheetDataOf<TId extends string>(
  templateExercises: readonly (WarmupSource<TId> & PrescribedExercise)[]
): WarmupSheetContent | null {
  const { steps } = warmupStepsOf(templateExercises)
  return steps.length > 0 ? warmupSheetOf(steps) : null
}

/** The sheet's content from the drills themselves. */
export const warmupSheetOf = (steps: readonly WarmupStep[]): WarmupSheetContent => ({
  summary: warmupSummary({ durationMin: minutesOf(steps), exerciseCount: steps.length }),
  steps: warmupSheetRows(steps),
})

/**
 * The sheet's rows, from the same steps the warm-up screen shows, so a timed,
 * distance or per-side step reads the same in both. Ids stay unique when a
 * warm-up repeats an exercise.
 */
function warmupSheetRows(steps: readonly WarmupStep[]): LiftRow[] {
  const seen = new Map<string, number>()
  return steps.map((step) => {
    const id = String(step.exerciseId)
    const count = (seen.get(id) ?? 0) + 1
    seen.set(id, count)
    return {
      id: count === 1 ? id : `${id}-${count}`,
      slug: step.slug,
      name: step.name,
      prescription: warmupStepPrescription(step),
      note: '',
    }
  })
}

/**
 * The warm-up sequence: the steps before the first lift, and whether the
 * athlete is still in them. A session that already has something logged
 * (a resume) opens past the warm-up.
 */
export function useWarmupSequence<TId extends string>(
  templateExercises: readonly WarmupSource<TId>[]
) {
  const [pending, setPending] = useState(true)
  const loadedRef = useRef(false)

  const { steps, minutes } = useMemo(() => warmupStepsOf(templateExercises), [templateExercises])

  /** Called once the session has loaded. Only the first call counts. */
  const load = useCallback((hasProgress: boolean) => {
    if (loadedRef.current) return
    loadedRef.current = true
    if (hasProgress) setPending(false)
  }, [])

  const finish = useCallback(() => setPending(false), [])

  return {
    steps,
    /** Minutes, from the drills. */
    minutes,
    /** The warm-up is on screen: there is one, and it hasn't been done or skipped. */
    active: pending && steps.length > 0,
    load,
    /** Done or skipped: on to the first lift. */
    finish,
  }
}
