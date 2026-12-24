import {
  addedSet,
  buildFinishClapDeck,
  compactLoad,
  countInWords,
  detectNewPR,
  estimatedMax,
  finishClapDeckOf,
  finishWeekProgress,
  coachingCues,
  editedSet,
  executeData,
  executeQueueData,
  exerciseDetailData,
  finishData,
  formatLoad,
  isTimedReps,
  countPhrase,
  liftsWeight,
  prescribedCount,
  liftNote,
  liftRows,
  loggedSummary,
  RPE_EXPLANATION,
  plannedLoad,
  plannedSets,
  prescriptionWithLoad,
  quickLog,
  rpeLabel,
  setEditData,
  setPlannedLoad,
  sheetLoggedSet,
  sheetLogsSet,
  shortDate,
  workoutDetailData,
  workoutReviewData,
  type PrescribedExercise,
} from '../workoutScreens'
import type { SetData } from '../workoutExecution'
import { parseDose } from '../../convex/doseUnits'
import * as fixtures from '../../components/screens/training/__tests__/fixtures/workout'

const open: SetData = { completed: false, skipped: false }
const logged = (reps: number, weight?: number, rpe?: number): SetData => ({
  completed: true,
  skipped: false,
  repsCompleted: reps,
  weight,
  rpe,
})

const squat: PrescribedExercise = {
  exerciseId: 'back_squat',
  sets: 3,
  reps: '8',
  restSeconds: 90,
  scaledSets: 4,
  scaledReps: '6',
  scaledRestSeconds: 120,
  tempo: '3-1-1-0',
  targetWeight: 135,
  percentOf1RM: 75,
  exercise: {
    name: 'Back Squat',
    tags: ['lower_body', 'bilateral', 'strength'],
    equipment: ['barbell', 'bodyweight'],
    instructions: '1. Brace your core\n2. Knees track over toes\n\n- Drive through mid-foot',
  },
}
const plank: PrescribedExercise = {
  exerciseId: 'plank',
  sets: 3,
  reps: '30s',
  isBodyweight: true,
  exercise: { name: 'Plank', equipment: ['bodyweight'] },
}
const lunge: PrescribedExercise = {
  exerciseId: 'lunge',
  sets: 1,
  reps: '10-12',
  percentOf1RM: 60,
  exercise: { name: 'Walking Lunge' },
}

describe('prescriptions and loads', () => {
  it('reads the scaled prescription, with the load when there is one', () => {
    expect(prescriptionWithLoad(squat)).toBe('4 × 6 · 135 lb')
    expect(prescriptionWithLoad(plank)).toBe('3 × 30s')
  })

  it('names the load or bodyweight, and nothing where there is no number to give', () => {
    expect([squat, plank, lunge, { exerciseId: 'x', sets: 1, reps: '5' }].map(liftNote)).toEqual([
      '135 lb',
      'Bodyweight',
      '',
      '',
    ])
  })

  it('has no load for zero or nothing', () => {
    expect([formatLoad(135), formatLoad(0), formatLoad(undefined), formatLoad(null)]).toEqual([
      '135 lb',
      null,
      null,
      null,
    ])
  })

  it('tells a hold from a count', () => {
    expect(['30s', '45 sec', ' 60S '].map(isTimedReps)).toEqual([true, true, true])
    expect(['8', '10-12', 'AMRAP', '5+'].map(isTimedReps)).toEqual([false, false, false, false])
  })

  it('gives a repeated exercise its own row id', () => {
    expect(liftRows([squat, plank, squat]).map((row) => row.id)).toEqual([
      'back_squat',
      'plank',
      'back_squat-2',
    ])
  })

  it("reads each lift row's prescription in words for VoiceOver (#343)", () => {
    expect(
      liftRows([squat, plank]).map((row) => [row.prescription, row.prescriptionLabel])
    ).toEqual([
      ['4 × 6', '4 sets of 6 reps'],
      ['3 × 30s', '3 sets of 30 seconds'],
    ])
  })

  it('writes a short date by hand', () => {
    expect(shortDate(new Date(2026, 10, 25))).toBe('Wed, Nov 25')
  })
})

describe('doses with their own unit (holds, carries, sprints, each side, steps)', () => {
  const carry: PrescribedExercise = {
    exerciseId: 'farmers_carry',
    sets: 3,
    reps: '10-12',
    scaledSets: 4,
    scaledReps: '20 m',
    scaledRestSeconds: 60,
    rpeTarget: { min: 6, max: 7 },
    exercise: { name: "Farmer's Carry" },
  }
  const pallof: PrescribedExercise = {
    exerciseId: 'pallof_press',
    sets: 3,
    reps: '12',
    scaledSets: 3,
    scaledReps: '8 each side',
    rpeTarget: { min: 7, max: 7 },
    exercise: { name: 'Pallof Press' },
  }
  const sidePlank: PrescribedExercise = {
    exerciseId: 'side_plank',
    sets: 3,
    reps: '30s',
    scaledReps: '30s each side',
    isBodyweight: true,
    exercise: { name: 'Side Plank' },
  }
  const walkingLunge: PrescribedExercise = {
    exerciseId: 'walking_lunge',
    sets: 3,
    reps: '12',
    scaledReps: '16 steps',
    exercise: { name: 'Walking Lunge' },
  }

  it('reads each unit from the prescription', () => {
    const units = ['8', '8 each side', '30s', '30s each side', '20 m', '20 yards', '16 steps'].map(
      (reps) => parseDose(reps)?.unit
    )
    expect(units).toEqual(['reps', 'reps', 'seconds', 'seconds', 'meters', 'yards', 'steps'])
    expect(isTimedReps('30s each side')).toBe(true)
  })

  it('keeps effort and "Pick a load" off the lift row', () => {
    expect([carry, pallof].map(liftNote)).toEqual(['', ''])
    expect(rpeLabel({ min: 8, max: 9 })).toBe('RPE 8–9')
  })

  it('names the gear a lift needs, after its load and in place of Bodyweight', () => {
    expect(liftNote({ ...pallof, equipmentNeeds: ['cable machine'] })).toBe('Needs cable machine')
    expect(liftNote({ ...carry, targetWeight: 50, equipmentNeeds: ['dumbbells'] })).toBe(
      '50 lb · Needs dumbbells'
    )
    expect(
      liftNote({
        exerciseId: 'pull',
        sets: 3,
        reps: '5',
        isBodyweight: true,
        equipmentNeeds: ['pull-up bar'],
      })
    ).toBe('Needs pull-up bar')
    expect(
      liftNote({ exerciseId: 'x', sets: 1, reps: '5', isBodyweight: true, equipmentNeeds: [] })
    ).toBe('Bodyweight')
  })

  it("labels the set rows in the prescription's unit", () => {
    const rows = (exercise: PrescribedExercise, sets: SetData[]) =>
      executeData({ exercises: [exercise], position: 0, sets, rest: null }).sets.map(
        (row) => row.reps
      )
    expect(rows(carry, [logged(20), open])).toEqual(['20 m', '20 m'])
    expect(rows(pallof, [logged(8), open])).toEqual(['8 each side', '8 each side'])
    expect(rows(sidePlank, [logged(30), open])).toEqual(['30s each side', '30s each side'])
    expect(rows(walkingLunge, [logged(16), open])).toEqual(['16 steps', '16 steps'])
  })

  it('logs the number the unit counts, and reads it back in that unit', () => {
    expect(quickLog([open], carry)?.data.repsCompleted).toBe(20)
    expect(quickLog([open], sidePlank)?.data.repsCompleted).toBe(30)
    expect(loggedSummary([logged(20), logged(20)], '20 m')).toBe('20 m, 20 m')
    // "each side" survives the log, said once
    expect(loggedSummary([logged(30), logged(25)], '30s each side')).toBe('30s, 25s each side')
    expect(loggedSummary([logged(8, 20), logged(8, 20)], '8 each side')).toBe(
      '20 lb × 8, 8 each side'
    )
    expect(loggedSummary([logged(16)], '16 steps')).toBe('16 steps')
    const countLabel = (exercise: PrescribedExercise) =>
      setEditData({ exercise, sets: [open], setIndex: 0 }).countLabel
    expect([carry, sidePlank, walkingLunge, pallof].map(countLabel)).toEqual([
      'meters',
      'seconds each side',
      'steps',
      'reps each side',
    ])
    // Log Set's accessibility label reads the count in the same unit
    expect(countPhrase(30, 'seconds each side')).toBe('30 seconds each side')
    expect(countPhrase(1, 'seconds each side')).toBe('1 second each side')
    expect(countPhrase(20, 'meters')).toBe('20 meters')
    expect(countPhrase(1)).toBe('1 rep')
    expect(countPhrase(6)).toBe('6 reps')
  })

  it('never counts meters, seconds or steps as lifted reps (regression)', () => {
    // A 20 m carry at 50 lb: no 1,000 lb moved, no 83 lb estimated max
    const carried = [
      { exerciseId: 'farmers_carry', completed: true, skipped: false, sets: [logged(20, 50)] },
    ]
    expect(
      detectNewPR({ exercises: [carry], completions: carried, maxes: { farmers_carry: 60 } })
    ).toBeNull()
    const data = finishData({
      workoutName: 'W',
      now: new Date(2026, 11, 2),
      elapsedSeconds: 600,
      exercises: [carry],
      completions: carried,
      maxes: { farmers_carry: 60 },
    })
    const kinds = (data.clapDeck ?? []).map((card) => card.kind)
    expect(kinds).not.toContain('volume')
    expect(kinds).not.toContain('pr')
    // "8 each side" counts one side's reps, as it always has: 8 × 20 lb per set
    const pressed = [
      { exerciseId: 'pallof_press', completed: true, skipped: false, sets: [logged(8, 20)] },
    ]
    const volume = finishData({
      workoutName: 'W',
      now: new Date(2026, 11, 2),
      elapsedSeconds: 600,
      exercises: [pallof],
      completions: pressed,
    }).clapDeck?.find((card) => card.kind === 'volume')
    expect(volume?.hero).toBe('160')
  })

  it('shows the target effort in Exercise detail when there is no load', () => {
    const terms = (exercise: PrescribedExercise) =>
      exerciseDetailData({ workoutName: 'W', exercise, primaryLabel: null }).terms
    const rest = { id: 'rest', text: 'Rest 1:00' }
    // It carries what RPE means, so the sheet can say it (#343)
    expect(terms(carry)).toEqual([
      { id: 'rpe', text: 'RPE 6–7', explanation: RPE_EXPLANATION },
      rest,
    ])
    // A load says it already: no RPE beside it
    expect(terms({ ...carry, targetWeight: 50 })).toEqual([rest])
    // A share of a max the athlete hasn't entered is no load: it said nothing before
    expect(terms({ ...carry, targetWeight: undefined, percentOf1RM: 65 })).toEqual(terms(carry))
    // The short "Bodyweight" note on the lift row stays as it is
    expect(liftNote({ ...sidePlank, rpeTarget: { min: 6, max: 7 } })).toBe('Bodyweight')
  })

  it('reads a prescription in minutes as seconds everywhere a set gets its number (regression)', () => {
    // An old session's plank of "1 min": 60 s, never 1
    const legacyPlank: PrescribedExercise = {
      exerciseId: 'plank',
      sets: 3,
      reps: '1 min',
      isBodyweight: true,
      exercise: { name: 'Plank' },
    }
    const rows = executeData({ exercises: [legacyPlank], position: 0, sets: [open], rest: null })
    expect(rows.sets.map((row) => row.reps)).toEqual(['60s'])
    expect(quickLog([open], legacyPlank)?.data.repsCompleted).toBe(60)
    expect(setEditData({ exercise: legacyPlank, sets: [open], setIndex: 0 }).reps).toBe(60)
    expect(loggedSummary([{ completed: true, skipped: false }], '1 min')).toBe('60s')
    expect(['8-10', '1 min', '20 m', 'AMRAP'].map(prescribedCount)).toEqual([8, 60, 20, 10])
  })

  it('counts no lifted work for a carry an old session wrote as reps (regression)', () => {
    // Version 1 prescribed the farmer's carry as 6 reps; the server takes no max from it
    const v1Carry: PrescribedExercise = {
      exerciseId: 'farmers_carry',
      sets: 3,
      reps: '10-12',
      scaledSets: 3,
      scaledReps: '6',
      exercise: {
        name: "Farmer's Carry",
        slug: 'farmers_carry',
        tags: ['full_body', 'carry', 'bilateral', 'strength', 'grip_endurance'],
      },
    }
    const carried = [
      { exerciseId: 'farmers_carry', completed: true, skipped: false, sets: [logged(6, 100)] },
    ]
    expect(liftsWeight(v1Carry)).toBe(false)
    expect(
      detectNewPR({ exercises: [v1Carry], completions: carried, maxes: { farmers_carry: 100 } })
    ).toBeNull()
    const deck =
      finishData({
        workoutName: 'W',
        now: new Date(2026, 11, 2),
        elapsedSeconds: 600,
        exercises: [v1Carry],
        completions: carried,
        maxes: { farmers_carry: 100 },
      }).clapDeck ?? []
    expect(deck.map((card) => card.kind)).not.toContain('volume')
    expect(deck.map((card) => card.kind)).not.toContain('pr')
    // The old prescription stays as it was shown
    const rows = executeData({ exercises: [v1Carry], position: 0, sets: [open], rest: null })
    expect(rows.sets.map((row) => row.reps)).toEqual(['6 reps'])
    // A squat still counts
    expect(
      liftsWeight({
        ...squat,
        exercise: { name: 'Back Squat', slug: 'back_squat', tags: ['strength'] },
      })
    ).toBe(true)
  })

  it('reads what the functions released before dose version 2 send', () => {
    // Old servers: bare rep strings, no rpeTarget, a % with no load, old step counts
    const oldCarry: PrescribedExercise = {
      exerciseId: 'farmers_carry',
      sets: 3,
      reps: '10-12',
      scaledSets: 3,
      scaledReps: '6',
      percentOf1RM: 35,
      exercise: { name: "Farmer's Carry" },
    }
    const oldLunge: PrescribedExercise = { ...walkingLunge, scaledReps: '6 steps' }
    const rows = (exercise: PrescribedExercise) =>
      executeData({ exercises: [exercise], position: 0, sets: [open], rest: null }).sets.map(
        (row) => row.reps
      )
    expect(rows(oldCarry)).toEqual(['6 reps'])
    expect(rows(oldLunge)).toEqual(['6 steps'])
    expect(liftNote(oldCarry)).toBe('')
    expect(
      exerciseDetailData({ workoutName: 'W', exercise: oldCarry, primaryLabel: null })
    ).toMatchObject({ prescriptionLabel: '3 sets of 6 reps', terms: [] })
    expect(loggedSummary([logged(30)], '30s each side')).toBe('30s each side')
  })

  it('spells a count out in words, its own number kept (#343)', () => {
    const cases: [written: string, words: string][] = [
      ['6', '6 reps'],
      ['1', '1 rep'],
      ['8-10', '8 to 10 reps'],
      // an en dash range is a range, never its first number (regression)
      ['8–10', '8 to 10 reps'],
      ['8-10 each', '8 to 10 reps each side'],
      ['30s', '30 seconds'],
      ['45 sec', '45 seconds'],
      ['1 min', '1 minute'],
      ['2 min', '2 minutes'],
      ['20 m', '20 meters'],
      ['20 yards', '20 yards'],
      ['16 steps', '16 steps'],
      ['30s each side', '30 seconds each side'],
      ['8 each', '8 reps each side'],
      ['8 each leg', '8 reps each leg'],
      // the seeded "/side" forms (convex/seed.ts)
      ['8/side', '8 reps each side'],
      ['6/side', '6 reps each side'],
      ['30 sec/side', '30 seconds each side'],
    ]
    expect(cases.map(([written]) => [written, countInWords(written)])).toEqual(cases)
  })

  it('keeps a count it cannot read as a whole exactly as written (#343 regression)', () => {
    const kept = ['3 rounds', '12 cals', 'AMRAP', '5+', '8 reps then hold', '30s hold', '']
    expect(kept.map((written) => [written, countInWords(written)])).toEqual(
      kept.map((written) => [written, written])
    )
  })

  it('never puts a misread count into the sheet or the row label (#343 regression)', () => {
    const rounds: PrescribedExercise = { ...squat, scaledReps: '3 rounds', targetWeight: undefined }
    const range: PrescribedExercise = { ...squat, scaledReps: '8–10', targetWeight: undefined }
    const perSide: PrescribedExercise = { ...squat, scaledReps: '8/side', targetWeight: undefined }
    expect(
      [rounds, range, perSide].map((exercise) => [
        liftRows([exercise])[0].prescriptionLabel,
        exerciseDetailData({ workoutName: 'W', exercise, primaryLabel: null }).prescriptionLabel,
      ])
    ).toEqual([
      ['4 sets of 3 rounds', '4 sets of 3 rounds'],
      ['4 sets of 8 to 10 reps', '4 sets of 8 to 10 reps'],
      ['4 sets of 8 reps each side', '4 sets of 8 reps each side'],
    ])
  })

  it('writes the prescription in words without "reps" after a unit', () => {
    const label = (exercise: PrescribedExercise) =>
      exerciseDetailData({ workoutName: 'W', exercise, primaryLabel: null }).prescriptionLabel
    expect([carry, pallof, sidePlank, walkingLunge, squat].map(label)).toEqual([
      '4 sets of 20 meters',
      '3 sets of 8 reps each side',
      '3 sets of 30 seconds each side',
      '3 sets of 16 steps',
      '4 sets of 6 reps at 135 lb',
    ])
  })
})

describe('workoutDetailData', () => {
  const base = {
    name: 'Lower Body Foundation',
    phaseWord: 'Build',
    exercises: [squat, plank],
    warmupSummary: null,
    primaryLabel: 'Start Workout',
  }

  it('marks a lift skipped for its equipment in a paused workout', () => {
    const data = workoutDetailData({
      ...base,
      exercises: [{ ...squat, equipmentSkipped: true }, plank],
    })
    expect(data.lifts[0].note).toBe('Skipped')
    expect(data.lifts[1].note).not.toBe('Skipped')
  })

  it('builds the header, the equipment line and the lift rows', () => {
    const data = workoutDetailData({
      ...base,
      week: 4,
      minutes: 45,
      warmupSummary: '~8 min · 9 exercises',
    })
    expect(data).toMatchObject({
      context: 'Build · Week 4',
      meta: '45 min · 2 exercises',
      // "bodyweight" is nothing to bring
      equipment: 'Barbell',
      warmup: { summary: '~8 min · 9 exercises' },
      notice: null,
    })
    expect(data.lifts).toEqual([
      {
        id: 'back_squat',
        name: 'Back Squat',
        prescription: '4 × 6',
        prescriptionLabel: '4 sets of 6 reps',
        note: '135 lb',
      },
      {
        id: 'plank',
        name: 'Plank',
        prescription: '3 × 30s',
        prescriptionLabel: '3 sets of 30 seconds',
        note: 'Bodyweight',
      },
    ])
  })

  it('leaves out what it does not know', () => {
    const data = workoutDetailData({ ...base, exercises: [plank] })
    expect(data).toMatchObject({
      context: 'Build',
      meta: '1 exercise',
      equipment: null,
      warmup: null,
    })
  })

  it('never writes the season length or a price', () => {
    const text = JSON.stringify([
      fixtures.WORKOUT_DETAIL,
      fixtures.WORKOUT_DETAIL_LOCKED,
      fixtures.FINISH,
      fixtures.EXECUTE,
    ])
    expect(text).not.toMatch(/1[23]\s*weeks|\$35/)
  })
})

describe('loggedSummary', () => {
  it('lists the reps once at one load, with the hardest RPE', () => {
    expect(loggedSummary([logged(6, 135, 7), logged(6, 135), logged(6, 135, 8)], '6')).toBe(
      '135 lb × 6, 6, 6 · RPE 8'
    )
  })

  it('gives each set its own load when they differ', () => {
    expect(loggedSummary([logged(10, 45), logged(8, 50)], '8-10')).toBe('45 lb × 10, 50 lb × 8')
  })

  it('reads a hold in seconds and a bodyweight set with no load', () => {
    expect(loggedSummary([logged(30), logged(30)], '30s')).toBe('30s, 30s')
    expect(loggedSummary([logged(12)], '12')).toBe('12')
  })

  it('uses saved seconds when no timed prescription is available', () => {
    const timed = { completed: true, skipped: false, durationSeconds: 27 }
    expect(loggedSummary([timed], '?')).toBe('27s')
    const unknown = { completed: true, skipped: false }
    expect(loggedSummary([logged(30), timed, unknown], '?', true)).toBe(
      '30s, 27s, Duration unavailable'
    )
    expect(loggedSummary([timed], '30s each side')).toBe('27s each side')
  })

  it('leaves skipped sets out, and says when nothing was logged', () => {
    expect(loggedSummary([logged(6, 135), { completed: false, skipped: true }], '6')).toBe(
      '135 lb × 6'
    )
    expect(loggedSummary([open, { completed: false, skipped: true }], '6')).toBe('Not logged')
  })
})

describe('workoutReviewData', () => {
  const review = workoutReviewData({
    name: 'Lower Body Foundation',
    completedAt: new Date(2026, 10, 25).getTime(),
    totalDurationSeconds: 45 * 60,
    exercises: [
      // Prescribed 3 in the template, 4 after scaling: all four were logged
      {
        exerciseId: 'back_squat',
        exerciseName: 'Back Squat',
        prescribedSets: 3,
        prescribedReps: '8',
        sets: [logged(6, 135), logged(6, 135), logged(6, 135), logged(6, 135)],
      },
      {
        exerciseId: 'plank',
        exerciseName: 'Plank',
        prescribedSets: 3,
        prescribedReps: '30s',
        sets: [logged(30), open, open],
      },
      {
        exerciseId: 'lunge',
        exerciseName: 'Walking Lunge',
        prescribedSets: 1,
        prescribedReps: '10-12',
      },
    ],
    plan: [squat, plank, lunge],
  })

  it('reads Done, Partial or Skipped from the sets actually logged, and says what fell short', () => {
    expect(review.lifts.map((lift) => [lift.status, lift.shortfall])).toEqual([
      ['Done', null],
      ['Partial', '1 of 3 sets'],
      ['Skipped', null],
    ])
  })

  it('puts each lift beside its plan, with the load when it has one', () => {
    expect(review.lifts.map((lift) => lift.plan)).toEqual([
      'Plan 4 × 6 · 135 lb',
      'Plan 3 × 30s',
      'Plan 1 × 10-12',
    ])
    expect(review).not.toHaveProperty('preview')
  })

  it('matches the plan by exercise, and leaves it out when the workout is gone', () => {
    const reordered = workoutReviewData({
      name: 'Lower Body Foundation',
      exercises: [
        { exerciseId: 'plank', exerciseName: 'Plank', prescribedSets: 3, prescribedReps: '30s' },
        { exerciseId: 'gone', exerciseName: 'Old Lift', prescribedSets: 2, prescribedReps: '8' },
      ],
      plan: [squat, plank],
    })
    expect(reordered.lifts.map((lift) => lift.plan)).toEqual(['Plan 3 × 30s', null])
    const noTemplate = workoutReviewData({
      name: 'Lower Body Foundation',
      exercises: [
        { exerciseId: 'plank', exerciseName: 'Plank', prescribedSets: 3, prescribedReps: '30s' },
      ],
      plan: [],
    })
    expect(noTemplate.lifts[0].plan).toBeNull()
  })

  it('labels logged sets in the unit of the session’s own plan (regression)', () => {
    // An older backend reports the template's "20 m"; the session showed 20 reps
    const carry = { ...squat, exerciseId: 'carry', scaledSets: 2, scaledReps: '20' }
    const review = workoutReviewData({
      name: 'Power & Conditioning',
      exercises: [
        {
          exerciseId: 'carry',
          exerciseName: 'Farmer’s Carry',
          prescribedSets: 2,
          prescribedReps: '20 m',
          sets: [logged(20, 50), logged(20, 50)],
        },
      ],
      plan: [carry],
    })
    expect(review.lifts[0].logged).not.toContain('20 m')
  })

  it('gives a repeated exercise each slot its own plan, first record to first slot', () => {
    // The hooks pass the plan in the template's order, as the records are saved
    const heavy = { ...squat, scaledSets: 5, scaledReps: '5' }
    const light = { ...squat, scaledSets: 3, scaledReps: '8', targetWeight: 95 }
    const repeated = workoutReviewData({
      name: 'Lower Body Foundation',
      exercises: [
        {
          exerciseId: 'back_squat',
          exerciseName: 'Back Squat',
          prescribedSets: 5,
          prescribedReps: '5',
        },
        { exerciseId: 'plank', exerciseName: 'Plank', prescribedSets: 3, prescribedReps: '30s' },
        {
          exerciseId: 'back_squat',
          exerciseName: 'Back Squat',
          prescribedSets: 3,
          prescribedReps: '8',
        },
      ],
      plan: [heavy, plank, light],
    })
    expect(repeated.lifts.map((lift) => lift.plan)).toEqual([
      'Plan 5 × 5 · 135 lb',
      'Plan 3 × 30s',
      'Plan 3 × 8 · 95 lb',
    ])
  })

  it('heads the review with the date and the totals', () => {
    expect(review).toMatchObject({ context: 'Wed, Nov 25 · Done', meta: '45 min · 5 sets logged' })
  })

  it("dates a session left open for days by its finish, where History's calendar crosses it off", () => {
    const longOpen = workoutReviewData({
      name: 'Lower Body Foundation',
      startedAt: new Date(2026, 10, 14, 18).getTime(),
      completedAt: new Date(2026, 10, 29, 9).getTime(),
      exercises: [],
      plan: [],
    })
    expect(longOpen.context).toBe('Sun, Nov 29 · Done')
  })
})

describe('exerciseDetailData', () => {
  it('builds one lift: summary, prescription, detail and cues', () => {
    expect(
      exerciseDetailData({
        workoutName: 'Lower Body Foundation',
        exercise: squat,
        primaryLabel: 'Start Back Squat',
      })
    ).toEqual({
      context: 'Lower Body Foundation',
      name: 'Back Squat',
      summary: 'Lower body, Bilateral · Barbell',
      prescription: '4 × 6 @ 135 lb',
      prescriptionLabel: '4 sets of 6 reps at 135 lb',
      terms: [{ id: 'rest', text: 'Rest 2:00' }],
      addMax: null,
      cues: ['Brace your core', 'Knees track over toes', 'Drive through mid-foot'],
      primaryLabel: 'Start Back Squat',
    })
  })

  describe('tempo', () => {
    const goblet: PrescribedExercise = {
      exerciseId: 'goblet_squat',
      sets: 3,
      reps: '8',
      exercise: {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: ['lower_body', 'squat', 'strength'],
        equipment: ['dumbbells'],
        instructions: 'Hold the weight at your chest. Sit between your knees.',
      },
    }
    const tempoOf = (exercise: PrescribedExercise) =>
      exerciseDetailData({ workoutName: 'W', exercise, primaryLabel: null }).terms.find(
        (term) => term.id === 'tempo'
      )

    it.each([
      ['2.1.2', 'Tempo 2-1-2', 'Lower for 2 seconds, pause for 1, lift for 2.'],
      ['2.0.2', 'Tempo 2-0-2', 'Lower for 2 seconds, lift for 2.'],
      ['1.1.1', 'Tempo 1-1-1', 'Lower for 1 second, pause for 1, lift for 1.'],
      ['3.1.x', 'Tempo 3-1-x', 'Lower for 3 seconds, pause for 1, lift as fast as you can.'],
      ['x.x.x', 'Tempo x-x-x', 'x means as fast as you can with good form.'],
    ])('shows %s with what it means', (tempo, text, explanation) => {
      expect(tempoOf({ ...goblet, tempo })).toMatchObject({ text, explanation })
    })

    it('comes between the effort and the rest', () => {
      const { terms } = exerciseDetailData({
        workoutName: 'W',
        exercise: { ...goblet, tempo: '2.1.2', rpeTarget: { min: 6, max: 7 }, restSeconds: 90 },
        primaryLabel: null,
      })
      expect(terms.map((term) => term.text)).toEqual(['RPE 6–7', 'Tempo 2-1-2', 'Rest 1:30'])
    })

    it('shows none when the server sends none, or a form the scaler never writes', () => {
      const unread = [undefined, '', '3010', 'X010', '3-1-1-0', '2.1', '2.1.2.0', 'Controlled']
      expect(unread.map((tempo) => tempoOf({ ...goblet, tempo }))).toEqual(
        unread.map(() => undefined)
      )
    })

    it('shows none for holds, carries, sprints, conditioning and mobility, even where an old session has one', () => {
      const work: [slug: string, tags: string[]][] = [
        ['plank', ['core', 'isometric']],
        ['farmers_carry', ['full_body', 'carry', 'strength']],
        ['shuttle_sprint', ['sprint', 'conditioning']],
        ['sled_push', ['conditioning']],
        ['cat_cow', ['mobility']],
      ]
      const shown = work.filter(([slug, tags]) =>
        tempoOf({ ...goblet, tempo: '2.1.2', exercise: { slug, tags } })
      )
      expect(shown).toEqual([])
    })

    it('never shows seconds on explosive work, however the tag is written', () => {
      const pushPress = (tag: string) => ({ slug: 'push_press', tags: ['push', tag] })
      for (const tag of ['explosive', 'Explosive']) {
        const exercise = pushPress(tag)
        expect(tempoOf({ ...goblet, tempo: '1.1.1', exercise })).toBeUndefined()
        expect(tempoOf({ ...goblet, tempo: 'x.x.x', exercise })?.text).toBe('Tempo x-x-x')
      }
    })

    it("gives way to the exercise's own instructions, even where an old session has one", () => {
      const timed = { ...goblet.exercise, instructions: 'Lower for 3-5 seconds.' }
      const controlled = { ...goblet.exercise, instructions: 'Lower the bar with control.' }
      expect(tempoOf({ ...goblet, tempo: '2.1.2', exercise: timed })).toBeUndefined()
      expect(tempoOf({ ...goblet, tempo: 'x.x.x', exercise: controlled })).toBeUndefined()
      // a controlled lowering agrees with a tempo counted in seconds
      expect(tempoOf({ ...goblet, tempo: '2.1.2', exercise: controlled })).toBeTruthy()
    })
  })

  it('never names a share of the 1RM: the reps and the load are the prescription', () => {
    const data = exerciseDetailData({
      workoutName: 'Lower Body A',
      exercise: { ...lunge, restSeconds: 60 },
      primaryLabel: null,
    })
    expect(data.terms).toEqual([{ id: 'rest', text: 'Rest 1:00' }])
    expect(JSON.stringify(data)).not.toMatch(/1RM|%/)
  })

  it('leaves out what a bodyweight hold does not have', () => {
    const data = exerciseDetailData({ workoutName: 'Core', exercise: plank, primaryLabel: null })
    expect(data).toMatchObject({
      summary: null,
      prescription: '3 × 30s',
      prescriptionLabel: '3 sets of 30 seconds',
      terms: [],
      cues: [],
    })
  })

  it('splits one paragraph of instructions into sentences, and caps the list', () => {
    expect(coachingCues('Brace first. Sit back! Stand tall.')).toEqual([
      'Brace first.',
      'Sit back!',
      'Stand tall.',
    ])
    expect(coachingCues('a\nb\nc\nd\ne\nf\ng\nh')).toHaveLength(6)
    expect(coachingCues(undefined)).toEqual([])
  })
})

describe('plannedLoad and quickLog', () => {
  it('carries the last logged load forward, before the prescribed one', () => {
    expect(plannedLoad([logged(6, 135), logged(6, 140), open], 135)).toBe(140)
    expect(plannedLoad([open, open], 135)).toBe(135)
    expect(plannedLoad([logged(12), open], undefined)).toBeUndefined()
  })

  it('logs the next set at the prescribed reps and the planned load', () => {
    expect(quickLog([logged(6, 140), open, open, open], squat)).toEqual({
      setIndex: 1,
      data: { completed: true, skipped: false, repsCompleted: 6, weight: 140 },
    })
  })

  it('logs a set with no weight as no weight', () => {
    expect(quickLog([open, open, open], plank)?.data).toEqual({
      completed: true,
      skipped: false,
      repsCompleted: 30,
      weight: undefined,
    })
  })

  it('has nothing to log once every set is logged or skipped', () => {
    expect(quickLog([logged(6, 135), { completed: false, skipped: true }], squat)).toBeNull()
  })

  it('logs a set planned in Set edit at its own reps, load and RPE', () => {
    const planned: SetData = { ...open, repsCompleted: 5, weight: 145, rpe: 8 }
    expect(quickLog([logged(6, 140), planned, open], squat)).toEqual({
      setIndex: 1,
      data: { completed: true, skipped: false, repsCompleted: 5, weight: 145, rpe: 8 },
    })
    // A planned load of 0 is no load, whatever was prescribed
    expect(quickLog([{ ...open, weight: 0 }], squat)?.data.weight).toBeUndefined()
  })
})

describe('setPlannedLoad and plannedSets', () => {
  it("reads an unlogged set's own planned load before the carried-forward one", () => {
    const sets = [logged(6, 140), { ...open, weight: 150 }, open]
    expect([0, 1, 2].map((index) => setPlannedLoad(sets, index, 135))).toEqual([140, 150, 140])
    expect(setPlannedLoad([{ ...open, weight: 0 }], 0, 135)).toBeUndefined()
  })

  it('plans the set without logging it, and carries the load to later sets planned the same', () => {
    const sets = [logged(6, 140), open, { ...open, weight: 160 }, open]
    expect(plannedSets(sets, 1, { reps: 5, load: 145, rpe: 8 }, 135)).toEqual([
      logged(6, 140),
      { completed: false, skipped: false, repsCompleted: 5, weight: 145, rpe: 8 },
      // Planned at another load: left alone
      { ...open, weight: 160 },
      { ...open, weight: 145 },
    ])
  })

  it('adds a load to a lift with none, through every set still to come', () => {
    expect(plannedSets([open, open, open], 0, { reps: 8, load: 10, rpe: 7 }, undefined)).toEqual([
      { completed: false, skipped: false, repsCompleted: 8, weight: 10, rpe: undefined },
      { ...open, weight: 10 },
      { ...open, weight: 10 },
    ])
  })

  it("keeps an RPE only when the athlete chose one, not the sheet's default", () => {
    expect(plannedSets([open], 0, { reps: 8, load: 10, rpe: 7 }, undefined)[0].rpe).toBeUndefined()
    expect(plannedSets([open], 0, { reps: 8, load: 10, rpe: 8 }, undefined)[0].rpe).toBe(8)
    // A set that already had RPE 8 planned, changed to 7, keeps 7
    expect(
      plannedSets([{ ...open, rpe: 8 }], 0, { reps: 8, load: 10, rpe: 7 }, undefined)[0].rpe
    ).toBe(7)
  })

  it('leaves logged and skipped sets alone, and un-skips the set it plans', () => {
    const skipped: SetData = { completed: false, skipped: true }
    expect(
      plannedSets([skipped, logged(6), skipped], 0, { reps: 6, load: 20, rpe: null }, 0)
    ).toEqual([
      { completed: false, skipped: false, repsCompleted: 6, weight: 20, rpe: undefined },
      logged(6),
      skipped,
    ])
  })
})

describe('executeData', () => {
  it('advances past equipment skips and offers Finish at the last available lift', () => {
    const data = executeData({
      exercises: [squat, { ...plank, equipmentSkipped: true }],
      position: 0,
      sets: [logged(6, 140)],
      rest: null,
    })
    expect(data.primaryLabel).toBe('Finish Workout')
    expect(data.next?.name).toBe('Finish workout')
  })
  const exercises = [squat, plank, lunge]

  it('shows the set in hand, the planned load on the sets to come, and what is next', () => {
    const data = executeData({
      exercises,
      position: 0,
      sets: [logged(6, 140), open, open, open],
      rest: null,
    })
    // No reps or load cards: the set rows are the one place for them
    expect(data).not.toHaveProperty('reps')
    expect(data).not.toHaveProperty('load')
    expect(data).toMatchObject({
      liftName: 'Back Squat',
      rest: null,
      next: { name: 'Plank', prescription: '3 × 30s' },
      primaryLabel: 'Log Set',
    })
    expect(data.sets).toEqual([
      { number: 1, reps: '6 reps', load: '140 lb', state: 'done' },
      { number: 2, reps: '6 reps', load: '140 lb', state: 'current' },
      { number: 3, reps: '6 reps', load: '140 lb', state: 'upcoming' },
      { number: 4, reps: '6 reps', load: '140 lb', state: 'upcoming' },
    ])
  })

  it('reads a bodyweight hold in seconds, and moves on once every set is logged', () => {
    const data = executeData({
      exercises,
      position: 1,
      sets: [logged(30), logged(25), { completed: false, skipped: true }],
      rest: null,
    })
    expect(data).toMatchObject({
      primaryLabel: 'Next Exercise',
      queueTab: { value: '2/3', accessibilityLabel: 'Exercises, 2 of 3. Open list to reorder.' },
    })
    expect(data.sets.map((set) => [set.reps, set.load, set.state])).toEqual([
      ['30s', 'Bodyweight', 'done'],
      ['25s', 'Bodyweight', 'done'],
      ['30s', 'Bodyweight', 'skipped'],
    ])
  })

  it('finishes from the last lift, and leaves the load out of a set with none', () => {
    const data = executeData({ exercises, position: 2, sets: [open], rest: null })
    // No load: the row offers "+ load" in its place
    expect(data.sets).toEqual([{ number: 1, reps: '10-12 reps', load: null, state: 'current' }])
    expect(data).toMatchObject({
      next: { name: 'Finish workout', prescription: null },
      primaryLabel: 'Log Set',
    })
    expect(executeData({ exercises, position: 2, sets: [logged(12)], rest: null })).toMatchObject({
      primaryLabel: 'Finish Workout',
    })
    // No "Set 1 of 1" line: the highlighted set row says which set is in hand
    expect(data).not.toHaveProperty('setLabel')
  })

  it('reads one rep as "1 rep", and a logged set with no load as no load', () => {
    const single = { ...squat, scaledReps: '1', targetWeight: undefined }
    const data = executeData({
      exercises: [single],
      position: 0,
      sets: [{ ...logged(1), weight: undefined }, open],
      rest: null,
    })
    expect(data.sets.map((set) => [set.reps, set.load, set.state])).toEqual([
      ['1 rep', null, 'done'],
      ['1 rep', null, 'current'],
    ])
  })

  it('shows a load added to the set in hand on its row and the sets after it, still unlogged', () => {
    const plannedAt10: SetData = { ...open, weight: 10 }
    const data = executeData({
      exercises,
      position: 1,
      sets: [{ ...plannedAt10, repsCompleted: 20 }, plannedAt10, plannedAt10],
      rest: null,
    })
    expect(data).toMatchObject({ primaryLabel: 'Log Set' })
    expect(data.sets.map((set) => [set.reps, set.load, set.state])).toEqual([
      ['20s', '10 lb', 'current'],
      ['30s', '10 lb', 'upcoming'],
      ['30s', '10 lb', 'upcoming'],
    ])
  })

  it('formats the rest for the card', () => {
    const data = executeData({
      exercises,
      position: 0,
      sets: [logged(6, 135), open, open, open],
      rest: { elapsedSeconds: 74, totalSeconds: 120, fraction: 74 / 120, done: false },
    })
    expect(data.rest).toEqual({ elapsed: '1:14', total: '2:00', fraction: 74 / 120 })
  })
})

describe('executeQueueData', () => {
  const exercises = [squat, plank, lunge]
  const completions = [
    { completed: true, sets: [logged(6, 135)] },
    { completed: false, sets: [logged(30), open, open] },
    undefined,
  ]

  it('marks what is done, what is in hand, and what is next', () => {
    const queue = executeQueueData({ exercises, position: 1, completions, hasWarmup: true })
    expect(queue.summary).toBe('1 of 3 done')
    expect(queue.entries).toEqual([
      { id: 'warmup', name: 'Warm-up', meta: 'Done', state: 'done' },
      { id: 'back_squat', name: 'Back Squat', meta: 'Done', state: 'done' },
      { id: 'plank', name: 'Plank', meta: 'Current · Set 2 of 3 · 3 × 30s', state: 'current' },
      { id: 'lunge', name: 'Walking Lunge', meta: '1 × 10-12', state: 'upcoming' },
    ])
  })

  it('has no warm-up entry for a workout without one', () => {
    expect(
      executeQueueData({ exercises, position: 0, completions, hasWarmup: false }).entries
    ).toHaveLength(3)
  })
})

describe('setEditData and editedSet', () => {
  it('opens an unlogged set at the prescribed reps and the load planned before it', () => {
    expect(
      setEditData({ exercise: squat, sets: [logged(6, 140), open, open, open], setIndex: 1 })
    ).toEqual({
      title: 'Set 2 · Back Squat',
      countLabel: 'reps',
      reps: 6,
      load: 140,
      loadUnit: 'lb',
      rpe: 7,
      isLogged: false,
      isSkipped: false,
      primaryLabel: 'Log Set',
      canSaveWithoutLogging: true,
    })
  })

  it('reads Log Set (and offers Save without logging) on the set in hand, Save otherwise', () => {
    const sets = [logged(6, 140), open, open, open]
    expect(setEditData({ exercise: squat, sets, setIndex: 1 })).toMatchObject({
      primaryLabel: 'Log Set',
      canSaveWithoutLogging: true,
    })
    // A logged set: Save corrects it
    expect(setEditData({ exercise: squat, sets, setIndex: 0 })).toMatchObject({
      primaryLabel: 'Save',
      canSaveWithoutLogging: false,
    })
    // A later set: Save plans it, the only button
    expect(setEditData({ exercise: squat, sets, setIndex: 2 })).toMatchObject({
      primaryLabel: 'Save',
      canSaveWithoutLogging: false,
    })
  })

  it('opens a logged set at what was logged', () => {
    expect(
      setEditData({ exercise: squat, sets: [logged(5, 150, 9), open], setIndex: 0 })
    ).toMatchObject({ reps: 5, load: 150, rpe: 9 })
  })

  it('opens an unlogged set at the plan saved for it', () => {
    expect(
      setEditData({
        exercise: squat,
        sets: [logged(6, 140), { ...open, repsCompleted: 5, weight: 150, rpe: 8 }],
        setIndex: 1,
      })
    ).toMatchObject({ reps: 5, load: 150, rpe: 8, isLogged: false })
  })

  it('opens a set with no weight at 0', () => {
    const data = setEditData({ exercise: plank, sets: [open], setIndex: 0 })
    expect(data).toMatchObject({ reps: 30, load: 0 })
    expect(data.usesConditioningRpe).toBeUndefined()
  })

  it('saves the edit as a logged set, and a load of 0 as no load', () => {
    expect(editedSet(open, { reps: 7, load: 140, rpe: 8 })).toEqual({
      completed: true,
      skipped: false,
      repsCompleted: 7,
      weight: 140,
      rpe: 8,
    })
    expect(
      editedSet({ completed: false, skipped: true }, { reps: 30, load: 0, rpe: null })
    ).toEqual({
      completed: true,
      skipped: false,
      repsCompleted: 30,
      weight: undefined,
      rpe: undefined,
    })
  })
})

describe('finishData', () => {
  const exercises = [squat, plank]
  const now = new Date(2026, 10, 25)

  it('sums up a fully logged workout', () => {
    const data = finishData({
      workoutName: 'Lower Body Foundation',
      now,
      elapsedSeconds: 45 * 60 + 20,
      exercises,
      completions: [
        {
          exerciseId: 'back_squat',
          completed: true,
          skipped: false,
          sets: [logged(6, 135), logged(6, 145)],
        },
        { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30)] },
      ],
    })
    expect(data).toEqual({
      subtitle: 'Lower Body Foundation · Wed, Nov 25',
      stats: [
        { value: '45', label: 'min' },
        { value: '3', label: 'sets' },
        { value: '145 lb', label: 'top set' },
      ],
      message: 'Every planned set logged.',
      logged: [
        { id: 'back_squat', name: 'Back Squat', detail: '135 lb × 6, 145 lb × 6', done: true },
        { id: 'plank', name: 'Plank', detail: '30s', done: true },
      ],
      clapDeck: [
        {
          kind: 'volume',
          hero: '1,680',
          eyebrow: 'TOTAL VOLUME',
          unit: 'LB MOVED',
          accessibilityLabel: 'Total volume, 1,680 lb moved.',
        },
        {
          kind: 'sets',
          hero: '3',
          eyebrow: 'LOWER BODY FOUNDATION',
          unit: 'SETS LOGGED',
          accessibilityLabel: 'Lower Body Foundation, 3 sets logged.',
        },
        {
          kind: 'topSet',
          hero: '145',
          eyebrow: 'TOP SET · BACK SQUAT',
          unit: 'LB',
          accessibilityLabel: 'Top set, Back Squat, 145 lb.',
        },
      ],
    })
  })

  it('says what was left, and counts exercises when no load was logged', () => {
    const data = finishData({
      workoutName: 'Core',
      now,
      elapsedSeconds: 20,
      exercises,
      completions: [
        { exerciseId: 'back_squat', completed: false, skipped: false, sets: [open, open] },
        { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30)] },
      ],
    })
    expect(data.stats).toEqual([
      // Never "0 min"
      { value: '1', label: 'min' },
      { value: '1', label: 'set' },
      { value: '1/2', label: 'exercises' },
    ])
    expect(data.message).toBe('1 of 3 planned sets logged.')
    expect(data.logged[0]).toMatchObject({ detail: 'Not logged', done: false })
  })
})

// The worst-case story fixtures are built with these functions. Storybook's
// play functions assert this copy; they are checked here too, since the
// stories do not run under Jest.
describe('worst-case story fixtures', () => {
  it('holds the copy the worst-case stories assert', () => {
    expect(fixtures.EXECUTE_NO_WEIGHT.liftName).toBe(fixtures.LONGEST_NAME)
    expect(fixtures.EXECUTE_NO_WEIGHT.sets.map((set) => [set.reps, set.load])).toEqual([
      ['8-10 reps', null],
      ['8-10 reps', null],
      ['8-10 reps', null],
    ])
    expect(fixtures.EXECUTE_BODYWEIGHT.liftName).toBe('Copenhagen Plank')
    expect(fixtures.EXECUTE_BODYWEIGHT.sets[0]).toEqual({
      number: 1,
      reps: '30s',
      load: 'Bodyweight',
      state: 'current',
    })
    expect(
      fixtures.EXECUTE_BODYWEIGHT_REPS.sets.map((set) => [set.reps, set.load, set.state])
    ).toEqual([
      ['8 reps', 'Bodyweight', 'done'],
      ['8 reps', 'Bodyweight', 'current'],
      ['8 reps', 'Bodyweight', 'upcoming'],
    ])
    expect(fixtures.EXECUTE_TIMED.sets.map((set) => [set.reps, set.load, set.state])).toEqual([
      ['40s', '70 lb', 'done'],
      ['40s', '70 lb', 'current'],
      ['40s', '70 lb', 'upcoming'],
    ])
    expect(fixtures.EXECUTE_TIMED.rest).toEqual({
      elapsed: '0:22',
      total: '1:00',
      fraction: 22 / 60,
    })
    expect(fixtures.EXECUTE_ONE_SET).toMatchObject({
      sets: [{ load: '225 lb', state: 'current' }],
      next: { name: 'Copenhagen Plank' },
    })
    expect(fixtures.EXECUTE_PAUSED_SESSION.sets.map((set) => set.state)).toEqual([
      'done',
      'done',
      'current',
    ])
    expect(fixtures.EXECUTE_PAUSED_SESSION.sets.map((set) => set.load)).toEqual([
      '45 lb',
      '50 lb',
      '50 lb',
    ])
    expect(fixtures.EXECUTE_LAST_LIFT_DONE).toMatchObject({
      primaryLabel: 'Finish Workout',
    })
    expect(fixtures.EXECUTE_QUEUE_WORST.summary).toBe('0 of 3 done')
    expect(fixtures.EXECUTE_QUEUE_WORST.entries[0].meta).toBe('Current · Set 3 of 3 · 3 × 8-10')
    expect(fixtures.SET_EDIT_NO_WEIGHT).toMatchObject({ load: 0, reps: 8 })
    expect(fixtures.WORKOUT_DETAIL_PAUSED.primaryLabel).toBe('Resume Workout')
    expect(fixtures.WORKOUT_DETAIL_LOCKED.primaryLabel).toBeNull()
    expect(fixtures.EXERCISE_DETAIL_WORST.prescription).toBe('3 × 8-10')
    expect(fixtures.FINISH_PARTIAL.message).toBe('4 of 6 planned sets logged.')
    expect(fixtures.FINISH_PARTIAL.stats[2]).toEqual({ value: '50 lb', label: 'top set' })
    expect(fixtures.WORKOUT_REVIEW_PARTIAL.lifts.map((lift) => lift.status)).toEqual([
      'Done',
      'Skipped',
      'Partial',
    ])
  })
})

describe('Set edit on the set in hand (playtest: partial sets finished as "Not logged")', () => {
  const sets = [logged(6, 140), open, open]

  it('logs the set in hand; a later set plans, and a logged one is corrected', () => {
    expect(sheetLogsSet(sets, 1)).toBe(true)
    expect(sheetLogsSet(sets, 2)).toBe(false)
    expect(sheetLogsSet(sets, 0)).toBe(false)
  })

  it('logs the reps and load entered, and an RPE only when the athlete chose one', () => {
    expect(sheetLoggedSet(open, { reps: 6, load: 10, rpe: 7 })).toEqual({
      completed: true,
      skipped: false,
      repsCompleted: 6,
      weight: 10,
      rpe: undefined,
    })
    expect(sheetLoggedSet(open, { reps: 6, load: 0, rpe: 9 })).toMatchObject({
      completed: true,
      weight: undefined,
      rpe: 9,
    })
  })

  it('shows the set in the finish summary and the review instead of "Not logged"', () => {
    const entered = sheetLoggedSet(open, { reps: 6, load: 10, rpe: 7 })
    expect(loggedSummary([entered, open, open], '8')).toBe('10 lb × 6')
  })
})

describe('"+ Add set" on Execute', () => {
  it("adds a set at the last set's reps and load, logged or planned", () => {
    expect(addedSet([logged(6, 140), logged(5, 145)], squat)).toEqual({
      completed: false,
      skipped: false,
      repsCompleted: 5,
      weight: 145,
    })
    expect(addedSet([{ ...open, repsCompleted: 4, weight: 150 }], squat)).toMatchObject({
      repsCompleted: 4,
      weight: 150,
    })
    // Nothing logged or planned: the prescription and its load
    expect(addedSet([open], squat)).toEqual({ completed: false, skipped: false, weight: 135 })
  })

  it('offers the row until the lift has its most extra sets, and the added set is in hand', () => {
    const allLogged = [logged(6), logged(6), logged(6), logged(6)]
    expect(
      executeData({ exercises: [squat], position: 0, sets: allLogged, rest: null })
    ).toMatchObject({
      canAddSet: true,
      primaryLabel: 'Finish Workout',
    })
    const withExtra = [...allLogged, addedSet(allLogged, squat)]
    const data = executeData({ exercises: [squat], position: 0, sets: withExtra, rest: null })
    expect(data.primaryLabel).toBe('Log Set')
    expect(data.sets[4].state).toBe('current')
    const capped = Array.from({ length: 8 }, () => logged(6))
    expect(
      executeData({ exercises: [squat], position: 0, sets: capped, rest: null }).canAddSet
    ).toBe(false)
  })
})

describe('buildFinishClapDeck', () => {
  const base = {
    workoutName: 'Lower Body Foundation',
    setsLogged: 16,
    totalWeightMoved: 14_200,
    topSet: { load: 135, liftName: 'Back Squat' },
  }
  const kinds = (deck: { kind: string }[]) => deck.map((card) => card.kind)
  const midWeek = { completed: 2, total: 3, week: 4, phase: 'GPP' }
  const weekDone = { completed: 3, total: 3, week: 4, phase: 'GPP' }

  it('opens an everyday mid-week workout on volume, with the week last', () => {
    const deck = buildFinishClapDeck({ ...base, weekProgress: midWeek })
    expect(kinds(deck)).toEqual(['volume', 'sets', 'topSet', 'week'])
    expect(deck[0]).toMatchObject({ hero: '14.2K', eyebrow: 'TOTAL VOLUME', unit: 'LB MOVED' })
    expect(deck[3]).toMatchObject({ hero: '2 / 3', eyebrow: 'BUILD · WEEK 4', unit: 'THIS WEEK' })
  })

  it('opens on the week when the session completes it', () => {
    const deck = buildFinishClapDeck({ ...base, weekProgress: weekDone })
    expect(kinds(deck)).toEqual(['week', 'volume', 'sets', 'topSet'])
    expect(deck[0]).toEqual({
      kind: 'week',
      hero: '3 / 3',
      eyebrow: 'WEEK 4 COMPLETE',
      unit: 'SESSIONS',
      accessibilityLabel: 'Week 4 complete, 3 of 3 sessions.',
    })
  })

  it('opens on a new best, then the completed week, and keeps a distinct top set', () => {
    const deck = buildFinishClapDeck({
      ...base,
      topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
      weekProgress: weekDone,
      newPR: { load: 245, liftName: 'Back Squat', single: true },
    })
    expect(kinds(deck)).toEqual(['pr', 'week', 'volume', 'sets', 'topSet'])
    expect(deck[0]).toEqual({
      kind: 'pr',
      hero: '245',
      eyebrow: 'NEW BEST · BACK SQUAT',
      unit: 'LB',
      accessibilityLabel: 'New best, Back Squat, 245 lb.',
    })
    expect(deck[4]).toMatchObject({ hero: '185', eyebrow: 'TOP SET · TRAP BAR DEADLIFT' })
  })

  it('puts a mid-week tally last on a PR day, and drops a top set identical to the PR', () => {
    const deck = buildFinishClapDeck({
      ...base,
      topSet: { load: 245, liftName: 'Back Squat' },
      weekProgress: midWeek,
      newPR: { load: 245, liftName: 'back squat', single: true },
    })
    expect(kinds(deck)).toEqual(['pr', 'volume', 'sets', 'week'])
  })

  it('names an estimated 1RM as one, in the same number it compared', () => {
    const deck = buildFinishClapDeck({
      ...base,
      newPR: { load: 162, liftName: 'Back Squat', single: false },
    })
    expect(deck[0]).toEqual({
      kind: 'pr',
      hero: '162',
      eyebrow: 'NEW EST. 1RM · BACK SQUAT',
      unit: 'LB',
      accessibilityLabel: 'New estimated 1RM, Back Squat, 162 lb.',
    })
    // The working set (135) is its own top-set card, not deduplicated against the estimate
    expect(kinds(deck)).toEqual(['pr', 'volume', 'sets', 'topSet'])
  })

  it('opens a bodyweight session on sets and cycles through reps and exercises too', () => {
    const deck = buildFinishClapDeck({
      ...base,
      totalWeightMoved: 0,
      topSet: null,
      totalReps: 72,
      exercises: { completed: 5, total: 5 },
      weekProgress: midWeek,
    })
    expect(kinds(deck)).toEqual(['sets', 'reps', 'exercises', 'week'])
    expect(deck[0]).toMatchObject({
      hero: '16',
      eyebrow: 'LOWER BODY FOUNDATION',
      unit: 'SETS LOGGED',
    })
    expect(deck[1]).toEqual({
      kind: 'reps',
      hero: '72',
      eyebrow: 'TOTAL REPS',
      unit: 'REPS LOGGED',
      accessibilityLabel: 'Total reps, 72 reps logged.',
    })
    expect(deck[2]).toEqual({
      kind: 'exercises',
      hero: '5 / 5',
      eyebrow: 'LOWER BODY FOUNDATION',
      unit: 'EXERCISES',
      accessibilityLabel: 'Lower Body Foundation, 5 of 5 exercises logged.',
    })
  })

  it('gives a bodyweight redo with no week progress multiple cards and excludes timed holds from reps', () => {
    const row = {
      exerciseId: 'inverted_row',
      sets: 3,
      reps: '8',
      isBodyweight: true,
      exercise: { name: 'Inverted Row' },
    }
    const pushUp = {
      exerciseId: 'push_up',
      sets: 3,
      reps: '8',
      isBodyweight: true,
      exercise: { name: 'Push-Up' },
    }
    const data = finishData({
      workoutName: 'Upper Body B - Deload',
      now: new Date(2026, 11, 2),
      elapsedSeconds: 60,
      exercises: [row, pushUp, plank],
      completions: [
        {
          exerciseId: 'inverted_row',
          completed: true,
          skipped: false,
          sets: [logged(8), logged(8), logged(8)],
        },
        {
          exerciseId: 'push_up',
          completed: true,
          skipped: false,
          sets: [logged(8), logged(8), logged(8)],
        },
        { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30)] },
      ],
      weekProgress: null,
    })
    expect(kinds([...(data.clapDeck ?? [])])).toEqual(['sets', 'reps', 'exercises'])
    expect(data.clapDeck?.[0]).toMatchObject({ hero: '7', unit: 'SETS LOGGED' })
    // 48 reps from row + push-up; plank's 30s hold is excluded
    expect(data.clapDeck?.[1]).toMatchObject({
      hero: '48',
      eyebrow: 'TOTAL REPS',
      unit: 'REPS LOGGED',
    })
    expect(data.clapDeck?.[2]).toMatchObject({ hero: '3 / 3', unit: 'EXERCISES' })
  })

  it('is never empty, and a single set reads in the singular', () => {
    expect(
      buildFinishClapDeck({ ...base, setsLogged: 0, totalWeightMoved: 0, topSet: null })
    ).toEqual([
      {
        kind: 'sets',
        hero: '0',
        eyebrow: 'LOWER BODY FOUNDATION',
        unit: 'DONE',
        accessibilityLabel: 'Lower Body Foundation, done.',
      },
    ])
    const one = buildFinishClapDeck({ ...base, setsLogged: 1, totalWeightMoved: 0, topSet: null })
    expect(one[0].unit).toBe('SET LOGGED')
  })

  it('leaves out a week with no planned sessions and a zero-load PR', () => {
    const deck = buildFinishClapDeck({
      ...base,
      weekProgress: { completed: 1, total: 0, week: 1, phase: 'GPP' },
      newPR: { load: 0, liftName: 'Back Squat', single: true },
    })
    expect(kinds(deck)).toEqual(['volume', 'sets', 'topSet'])
  })
})

describe('compactLoad', () => {
  it('compacts from 10,000 up and groups below it', () => {
    expect(compactLoad(14_200)).toBe('14.2K')
    expect(compactLoad(20_000)).toBe('20K')
    expect(compactLoad(4850)).toBe('4,850')
    expect(compactLoad(9999.6)).toBe('10K')
  })
})

describe('detectNewPR', () => {
  const exercises = [squat, plank]
  const completions = [
    {
      exerciseId: 'back_squat',
      completed: true,
      skipped: false,
      sets: [logged(5, 225), logged(3, 245)],
    },
    { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30)] },
  ]
  const squatSets = (...sets: SetData[]) => [
    { exerciseId: 'back_squat', completed: true, skipped: false, sets },
  ]

  it('computes a max exactly as userMaxes.calculateAndSaveMax does', () => {
    // More reps: Epley, rounded to the pound
    expect(estimatedMax(245, 3)).toBe(270)
    expect(estimatedMax(100, 4)).toBe(113)
    // A single is its own load, unrounded
    expect(estimatedMax(152.5, 1)).toBe(152.5)
    expect(estimatedMax(100.25, 1)).toBe(100.25)
    expect(estimatedMax(0, 5)).toBe(0)
  })

  it('reports the estimated 1RM it compared, not the working weight', () => {
    // 135 × 6 is an estimated 1RM of 162, over a stored 150
    expect(
      detectNewPR({
        exercises: [squat],
        completions: squatSets(logged(6, 135)),
        maxes: { back_squat: 150 },
      })
    ).toEqual({ load: 162, liftName: 'Back Squat', single: false })
    // The best estimate wins: 245 × 3 (270) over 225 × 5 (263)
    expect(detectNewPR({ exercises, completions, maxes: { back_squat: 260 } })).toEqual({
      load: 270,
      liftName: 'Back Squat',
      single: false,
    })
  })

  it('calls a heavier single a new best', () => {
    expect(
      detectNewPR({
        exercises: [squat],
        completions: squatSets(logged(1, 255)),
        maxes: { back_squat: 250 },
      })
    ).toEqual({ load: 255, liftName: 'Back Squat', single: true })
  })

  it('compares strictly against the stored max, unrounded, as Convex does', () => {
    const pr = (set: SetData, stored: number) =>
      detectNewPR({
        exercises: [squat],
        completions: squatSets(set),
        maxes: { back_squat: stored },
      })
    // A fractional single keeps its load, on the card too
    expect(pr(logged(1, 152.5), 150)).toEqual({ load: 152.5, liftName: 'Back Squat', single: true })
    expect(pr(logged(1, 100.25), 100)).toEqual({
      load: 100.25,
      liftName: 'Back Squat',
      single: true,
    })
    // 100 × 4 is 113, which is over a stored 112.75 and not over a stored 113
    expect(pr(logged(4, 100), 112.75)).toEqual({ load: 113, liftName: 'Back Squat', single: false })
    expect(pr(logged(4, 100), 113)).toBeNull()
  })

  it('shows a fractional best as it is, and a whole one without a decimal', () => {
    const card = (load: number) =>
      buildFinishClapDeck({
        workoutName: 'Lower',
        setsLogged: 1,
        totalWeightMoved: 0,
        topSet: null,
        newPR: { load, liftName: 'Back Squat', single: true },
      })[0]
    expect(card(152.5)).toMatchObject({
      hero: '152.5',
      accessibilityLabel: 'New best, Back Squat, 152.5 lb.',
    })
    expect(card(100.25).hero).toBe('100.25')
    expect(card(245).hero).toBe('245')
  })

  it('never invents one: no maxes loaded, no stored max, or not beaten', () => {
    expect(detectNewPR({ exercises, completions, maxes: undefined })).toBeNull()
    expect(detectNewPR({ exercises, completions, maxes: {} })).toBeNull()
    expect(detectNewPR({ exercises, completions, maxes: { back_squat: 300 } })).toBeNull()
  })

  it('never reads a timed hold as reps', () => {
    const weightedPlank = [
      { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30, 50)] },
    ]
    expect(
      detectNewPR({ exercises: [plank], completions: weightedPlank, maxes: { plank: 40 } })
    ).toBeNull()
  })
})

describe('finishWeekProgress', () => {
  const T1 = 'template_w2_d1'
  const T2 = 'template_w2_d2'
  const T3 = 'template_w2_d3'
  const slot = (
    templateId: string,
    week: number,
    day: number,
    isCompleted: boolean,
    isInProgress = false
  ) => ({
    templateId,
    phase: 'GPP',
    week,
    day,
    isCompleted,
    isInProgress,
  })
  /** A 5-week phase: weeks 2 and 3 both use template week 2. */
  const calendar = (
    current: { week: number; day: number },
    workouts: ReturnType<typeof slot>[]
  ) => ({
    calendarData: {
      '2026-11-02': { workouts: workouts.slice(0, 3) },
      '2026-11-09': { workouts: workouts.slice(3) },
    },
    trainingDays: [1, 3, 5],
    currentPhase: 'GPP',
    currentWeek: current.week,
    currentDay: current.day,
  })

  it("counts the athlete's week, not the template's: week 3, day 1 of a 5-week phase is 1 of 3", () => {
    const progress = finishWeekProgress({
      templateId: T1,
      calendar: calendar({ week: 3, day: 1 }, [
        slot(T1, 2, 1, true),
        slot(T2, 2, 2, true),
        slot(T3, 2, 3, true),
        slot(T1, 3, 1, false, true),
        slot(T2, 3, 2, false),
        slot(T3, 3, 3, false),
      ]),
    })
    expect(progress).toEqual({ completed: 1, total: 3, week: 3, phase: 'GPP' })
  })

  it('does not claim a later repeat when confirmation precedes the first calendar', () => {
    const input = {
      templateId: T1,
      completionConfirmed: true,
      calendar: calendar({ week: 4, day: 1 }, [slot(T1, 3, 3, true), slot(T1, 4, 1, false, true)]),
    }
    expect(finishWeekProgress(input)).toBeNull()
    expect(finishWeekProgress({ ...input, slotKey: 'GPP-3-3' })).toEqual({
      completed: 1,
      total: 3,
      week: 3,
      phase: 'GPP',
    })
  })

  it('completes the week on its last session', () => {
    const progress = finishWeekProgress({
      templateId: T3,
      calendar: calendar({ week: 3, day: 3 }, [
        slot(T1, 2, 1, true),
        slot(T2, 2, 2, true),
        slot(T3, 2, 3, true),
        slot(T1, 3, 1, true),
        slot(T2, 3, 2, true),
        slot(T3, 3, 3, false),
      ]),
    })
    expect(progress).toEqual({ completed: 3, total: 3, week: 3, phase: 'GPP' })
  })

  it('ignores a history row the calendar adds for a late-logged earlier workout', () => {
    // Week 3's own slots are all still to do. An earlier workout (template
    // week 3, day 2) logged late shows on one of week 3's days as a history
    // row, keyed GPP-3-2 and always completed: it is not week 3's day 2.
    const progress = finishWeekProgress({
      templateId: T1,
      calendar: calendar({ week: 3, day: 1 }, [
        slot(T1, 3, 1, false, true),
        slot(T2, 3, 2, false),
        slot(T3, 3, 3, false),
        slot('late_logged', 3, 2, true),
      ]),
    })
    expect(progress).toEqual({ completed: 1, total: 3, week: 3, phase: 'GPP' })
  })

  it('finds an overridden workout by the slot it sits in', () => {
    const progress = finishWeekProgress({
      templateId: 'swapped_in',
      calendar: calendar({ week: 2, day: 2 }, [
        slot(T1, 2, 1, true),
        slot('swapped_in', 2, 2, false),
        slot(T3, 2, 3, false),
      ]),
    })
    expect(progress).toEqual({ completed: 2, total: 3, week: 2, phase: 'GPP' })
  })

  it("is undefined while the calendar loads, and null when the slot can't be told", () => {
    expect(finishWeekProgress({ templateId: T1, calendar: undefined })).toBeUndefined()
    expect(finishWeekProgress({ templateId: T1, calendar: null })).toBeNull()
    expect(
      finishWeekProgress({ templateId: undefined, calendar: calendar({ week: 2, day: 1 }, []) })
    ).toBeNull()
    // A redo of a workout already done this week
    expect(
      finishWeekProgress({
        templateId: T1,
        calendar: calendar({ week: 2, day: 3 }, [
          slot(T1, 2, 1, true),
          slot(T2, 2, 2, true),
          slot(T3, 2, 3, false),
        ]),
      })
    ).toBeNull()
  })
})

describe('finishData deck', () => {
  const now = new Date(2026, 10, 25)
  it('opens on a new best when stored maxes are beaten, and on the week when it completes', () => {
    const data = finishData({
      workoutName: 'Lower Body Foundation',
      now,
      elapsedSeconds: 600,
      exercises: [squat, plank],
      completions: [
        { exerciseId: 'back_squat', completed: true, skipped: false, sets: [logged(1, 255)] },
        { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30)] },
      ],
      weekProgress: { completed: 3, total: 3, week: 4, phase: 'SPP' },
      maxes: { back_squat: 250 },
    })
    // The PR is a single at the top set's load, so the top-set card is left out
    expect(data.clapDeck?.map((card) => card.kind)).toEqual(['pr', 'week', 'volume', 'sets'])
    expect(data.clapDeck?.[0].hero).toBe('255')
  })

  it('moves no tonnage on a weighted timed hold', () => {
    const data = finishData({
      workoutName: 'Core',
      now,
      elapsedSeconds: 600,
      exercises: [squat, plank],
      completions: [
        { exerciseId: 'back_squat', completed: true, skipped: false, sets: [logged(5, 100)] },
        // A 50 lb plank for 30s: quickLog writes the seconds as reps
        { exerciseId: 'plank', completed: true, skipped: false, sets: [logged(30, 50)] },
      ],
      maxes: { plank: 10 },
    })
    expect(data.clapDeck?.[0]).toMatchObject({ kind: 'volume', hero: '500' })
    expect(data.clapDeck?.some((card) => card.kind === 'pr')).toBe(false)
  })

  it('falls back to a sets card for data built without a deck', () => {
    const { clapDeck: _deck, ...legacy } = fixtures.FINISH
    expect(finishClapDeckOf(legacy)).toEqual([
      {
        kind: 'sets',
        hero: '16',
        eyebrow: 'LOWER BODY FOUNDATION',
        unit: 'SETS LOGGED',
        accessibilityLabel: 'Lower Body Foundation, 16 sets logged.',
      },
    ])
    expect(finishClapDeckOf(fixtures.FINISH_PR)[0].kind).toBe('pr')
  })
})

describe('suggested weights (docs/RELATED_LIFT_WEIGHTS.md)', () => {
  const press: PrescribedExercise = {
    exerciseId: 'db_bench_press',
    sets: 3,
    reps: '8',
    rpeTarget: { min: 7, max: 8 },
    targetWeight: 55,
    loadSource: 'estimate',
    estimatedFrom: { slug: 'bench_press', name: 'Bench Press', oneRepMax: 180 },
    eachHand: true,
    exercise: { name: 'Dumbbell Bench Press' },
  }
  const lifted: PrescribedExercise = { ...press, loadSource: 'logged', estimatedFrom: undefined }
  const unknown: PrescribedExercise = {
    ...press,
    targetWeight: undefined,
    loadSource: undefined,
    estimatedFrom: undefined,
    maxNeeded: { slug: 'bench_press', name: 'Bench Press' },
  }
  const WHY = 'Estimated from your 180 lb bench press. Adjust to what feels right.'
  const detail = (exercise: PrescribedExercise) =>
    exerciseDetailData({ workoutName: 'W', exercise, primaryLabel: null })
  const execute = (exercise: PrescribedExercise, sets: SetData[]) =>
    executeData({ exercises: [exercise], position: 0, sets, rest: null }).sets

  it('says about, says each hand, and explains itself in the lift sheet', () => {
    expect(liftNote(press)).toBe('About 55 lb each hand')
    expect(detail(press)).toMatchObject({
      prescription: '3 × 8',
      prescriptionLabel: '3 sets of 8 reps',
      addMax: null,
    })
    expect(detail(press).terms).toEqual([
      { id: 'load', text: 'About 55 lb each hand', explanation: WHY },
      { id: 'rpe', text: 'RPE 7–8', explanation: RPE_EXPLANATION },
    ])
  })

  it('drops about, the reason and the effort for a weight they have lifted', () => {
    expect(liftNote(lifted)).toBe('55 lb each hand')
    expect(detail(lifted)).toMatchObject({
      prescription: '3 × 8 @ 55 lb each hand',
      prescriptionLabel: '3 sets of 8 reps at 55 lb each hand',
      terms: [],
    })
  })

  it('shows the effort and offers the max where there is no weight', () => {
    expect(liftNote(unknown)).toBe('')
    expect(detail(unknown).terms.map((term) => term.text)).toEqual(['RPE 7–8'])
    expect(detail(unknown).addMax).toEqual({
      slug: 'bench_press',
      label: 'Add your bench press max',
    })
  })

  it('says about once in Execute, on the set in hand, until a set is logged', () => {
    expect(execute(press, [open, open]).map((row) => row.load)).toEqual(['About 55 lb', '55 lb'])
    expect(execute(press, [logged(8, 55), open]).map((row) => row.load)).toEqual(['55 lb', '55 lb'])
    expect(execute(press, [logged(8, 60), open]).map((row) => row.load)).toEqual(['60 lb', '60 lb'])
    // Their own plan for the set is no estimate
    expect(execute(press, [{ ...open, weight: 50 }, open])[0].load).toBe('50 lb')
    expect(execute(press, [open])[0].eachHand).toBe(true)
    expect(execute({ ...press, eachHand: undefined }, [open])[0].eachHand).toBeUndefined()
  })

  it('logs the estimate as the plain number it is', () => {
    expect(quickLog([open], press)?.data.weight).toBe(55)
  })

  it('says how to choose the weight in Set edit, only while there is a choice', () => {
    const edit = (exercise: PrescribedExercise, sets: SetData[], setIndex = 0) =>
      setEditData({ exercise, sets, setIndex })
    expect(edit(press, [open])).toMatchObject({ load: 55, loadEachHand: true, loadHint: WHY })
    expect(edit(press, [logged(8, 60), open], 1).loadHint).toBeUndefined()
    expect(edit(press, [logged(8, 60)]).loadHint).toBeUndefined()
    expect(edit(unknown, [open])).toMatchObject({ load: 0, loadHint: 'Aim for RPE 7–8.' })
    expect(edit(lifted, [open]).loadHint).toBeUndefined()
    // Bodyweight work asks for no weight
    expect(edit({ ...unknown, isBodyweight: true }, [open]).loadHint).toBeUndefined()
  })

  it('keeps the Next line and the queue short', () => {
    expect(prescriptionWithLoad(press)).toBe('3 × 8 · About 55 lb')
  })

  it('finds no new best in a lift with no max of its own', () => {
    const completions = [{ sets: [logged(8, 200)] }] as never
    const best = (maxes: Record<string, number>) =>
      detectNewPR({ exercises: [press], completions, maxes })
    expect(best({ bench_press: 180 })).toBeNull()
  })
})
