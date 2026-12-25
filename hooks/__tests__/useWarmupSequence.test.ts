import { workoutMinutes } from '../../lib/workoutMinutes'
import {
  groupWarmupPhases,
  warmupPhaseLabel,
  warmupSheetDataOf,
  warmupStepPrescription,
  warmupStepsOf,
  type WarmupStep,
} from '../useWarmupSequence'

const step = (
  exerciseId: string,
  warmupPhase: string | undefined,
  orderIndex: number
): WarmupStep => ({
  exerciseId,
  name: exerciseId,
  sets: 1,
  reps: '30s',
  restSeconds: 0,
  warmupPhase,
  section: 'warmup',
  orderIndex,
})

describe('warmupPhaseLabel', () => {
  it('uses the warm-up config name for known phases', () => {
    expect(warmupPhaseLabel('foam_rolling')).toBe('Foam Rolling')
    expect(warmupPhaseLabel('core_isometric')).toBe('Core Isometric')
  })

  it('turns an unknown slug into a sentence-case name', () => {
    expect(warmupPhaseLabel('dynamic_stretching')).toBe('Dynamic stretching')
  })

  it('names steps with no phase Prep', () => {
    expect(warmupPhaseLabel(undefined)).toBe('Prep')
    expect(warmupPhaseLabel('')).toBe('Prep')
  })
})

describe('groupWarmupPhases', () => {
  it('groups steps by phase in first-seen order and keeps each step index', () => {
    const groups = groupWarmupPhases([
      step('roll', 'foam_rolling', 0),
      step('hips', 'mobility', 1),
      step('ankles', 'mobility', 2),
      step('plank', 'core_isometric', 3),
    ])
    expect(groups.map((g) => [g.key, g.label, g.steps.map((s) => s.index)])).toEqual([
      ['foam_rolling', 'Foam Rolling', [0]],
      ['mobility', 'Mobility', [1, 2]],
      ['core_isometric', 'Core Isometric', [3]],
    ])
  })

  it('puts every step without a phase into one group', () => {
    const groups = groupWarmupPhases([
      step('a', undefined, 0),
      step('b', 'mobility', 1),
      step('c', undefined, 2),
    ])
    expect(groups.map((g) => [g.key, g.steps.map((s) => s.index)])).toEqual([
      ['', [0, 2]],
      ['mobility', [1]],
    ])
  })

  it('returns no groups for no steps', () => {
    expect(groupWarmupPhases([])).toEqual([])
  })
})

describe('warmupSheetDataOf', () => {
  // As getWorkoutWithScaling returns them: intensity scaling fields on every
  // exercise, warm-up steps included
  const scaled = (
    exerciseId: string,
    name: string,
    sets: number,
    reps: string,
    warmupPhase: string,
    orderIndex: number,
    scaledSets: number,
    scaledReps: string
  ) => ({
    exerciseId,
    sets,
    reps,
    restSeconds: 0,
    orderIndex,
    section: 'warmup',
    warmupPhase,
    scaledSets,
    scaledReps,
    exercise: { name, slug: exerciseId },
  })
  const template = [
    scaled('roll', 'Foam Roll Quads', 1, '30s', 'foam_rolling', 0, 3, '8'),
    scaled('lunge', 'Walking Lunge', 1, '20m', 'mobility', 1, 3, '20'),
    scaled('lunge', 'Walking Lunge', 2, '5 each side', 'mobility', 2, 3, '5'),
    {
      exerciseId: 'bench',
      sets: 4,
      reps: '6',
      restSeconds: 120,
      orderIndex: 3,
      section: 'main',
      scaledSets: 4,
      scaledReps: '6',
      exercise: { name: 'Bench Press' },
    },
  ]

  it('reads each step as the warm-up screen does, not the scaled lift prescription', () => {
    const sheet = warmupSheetDataOf(template)
    expect(sheet?.steps.map((row) => [row.name, row.prescription])).toEqual([
      ['Foam Roll Quads', '30s'],
      ['Walking Lunge', '20m'],
      ['Walking Lunge', '2 × 5 each side'],
    ])
    // The same line the warm-up screen draws for each step
    const { steps } = warmupStepsOf(template)
    expect(sheet?.steps.map((row) => row.prescription)).toEqual(steps.map(warmupStepPrescription))
  })

  it('names the exercise each picture shows, in the sheet and on the warm-up', () => {
    const slugs = ['roll', 'lunge', 'lunge']
    expect(warmupStepsOf(template).steps.map((row) => row.slug)).toEqual(slugs)
    expect(warmupSheetDataOf(template)?.steps.map((row) => row.slug)).toEqual(slugs)
  })

  it('keeps row ids unique when a warm-up repeats an exercise, with no note', () => {
    const sheet = warmupSheetDataOf(template)
    expect(sheet?.steps.map((row) => [row.id, row.note])).toEqual([
      ['roll', ''],
      ['lunge', ''],
      ['lunge-2', ''],
    ])
  })

  it('takes its minutes from the drills, by the formula the whole workout uses', () => {
    const rows = template.slice(0, 3).map(({ sets, reps, restSeconds }) => ({
      kind: 'warmup' as const,
      sets,
      reps,
      restSeconds,
      buildUp: false,
    }))
    const minutes = Math.round(workoutMinutes(rows))
    expect(warmupStepsOf(template).minutes).toBe(minutes)
    expect(warmupSheetDataOf(template)?.summary).toBe(`~${minutes} min · 3 exercises`)
  })

  it('is null for a workout with no warm-up', () => {
    expect(warmupSheetDataOf(template.slice(3))).toBeNull()
  })
})
