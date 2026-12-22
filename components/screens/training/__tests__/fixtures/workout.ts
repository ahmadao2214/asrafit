/**
 * Story fixtures for the workout screens (Page 02: Workout detail, Exercise
 * detail, Execute and its overlays, Set edit, the completed review, and the
 * finish strip).
 *
 * The first half is the approved picture: the basketball sample session,
 * Lower Body Foundation, week 4 of Build. The second half is worst cases,
 * built with the same functions the routes use (`lib/workoutScreens.ts`), so a
 * story shows what real data does to the screen.
 */
import {
  buildFinishClapDeck,
  executeData,
  executeQueueData,
  exerciseDetailData,
  finishData,
  setEditData,
  workoutDetailData,
  workoutReviewData,
  type ExecuteData,
  type ExecuteQueueData,
  type ExerciseDetailData,
  type FinishData,
  type PrescribedExercise,
  type SetEditData,
  type WorkoutDetailData,
  type WorkoutReviewData,
} from '../../../../../lib/workoutScreens'
import type { ExerciseCompletion, SetData } from '../../../../../lib/workoutExecution'

// ─────────────────────────────────────────────────────────────────────────────
// The approved picture
// ─────────────────────────────────────────────────────────────────────────────

export const WORKOUT_DETAIL: WorkoutDetailData = {
  context: 'Build · Week 4 of 4',
  name: 'Lower Body Foundation',
  meta: '45 min · 5 exercises',
  equipment: 'Barbell · Dumbbells · Bench',
  warmup: { summary: '4 steps · 3 min 30 s' },
  lifts: [
    { id: 'back-squat', name: 'Back Squat', prescription: '4 × 6', note: '135 lb' },
    { id: 'trap-bar-deadlift', name: 'Trap Bar Deadlift', prescription: '3 × 5', note: '185 lb' },
    {
      id: 'single-leg-rdl',
      name: 'Single-Leg Romanian Deadlift',
      prescription: '3 × 8',
      note: '30 lb · each side',
    },
    {
      id: 'walking-lunge',
      name: 'Walking Lunge',
      prescription: '3 × 10',
      note: '25 lb · each side',
    },
    { id: 'plank', name: 'Plank', prescription: '3 × 30s', note: 'Bodyweight' },
  ],
  notice: null,
  primaryLabel: 'Start Workout',
}

export const WORKOUT_REVIEW: WorkoutReviewData = {
  context: 'Wed, Nov 25 · Done',
  name: 'Lower Body Foundation',
  meta: '45 min · 15 sets logged',
  lifts: [
    {
      id: 'back-squat',
      name: 'Back Squat',
      logged: '135 lb × 6, 6, 6, 6 · RPE 7',
      status: 'Done',
      shortfall: null,
      plan: 'Plan 4 × 6 · 135 lb',
    },
    {
      id: 'trap-bar-deadlift',
      name: 'Trap Bar Deadlift',
      logged: '185 lb × 5, 5, 5 · RPE 8',
      status: 'Done',
      shortfall: null,
      plan: 'Plan 3 × 5 · 185 lb',
    },
    {
      id: 'single-leg-rdl',
      name: 'Single-Leg Romanian Deadlift',
      logged: '30 lb × 8, 8',
      status: 'Partial',
      shortfall: '2 of 3 sets',
      plan: 'Plan 3 × 8 · 30 lb',
    },
    {
      id: 'walking-lunge',
      name: 'Walking Lunge',
      logged: '25 lb × 10, 10, 10',
      status: 'Done',
      shortfall: null,
      plan: 'Plan 3 × 10 · 25 lb',
    },
    {
      id: 'plank',
      name: 'Plank',
      logged: '30s, 30s, 30s',
      status: 'Done',
      shortfall: null,
      plan: 'Plan 3 × 30s',
    },
  ],
}

export const EXERCISE_DETAIL: ExerciseDetailData = {
  context: 'Lower Body Foundation',
  name: 'Back Squat',
  summary: 'Primary lower body · Barbell',
  demo: { caption: 'Form demo · 0:24', view: 'Side view' },
  prescription: '4 × 6 @ 135 lb',
  prescriptionLabel: '4 sets of 6 reps at 135 lb',
  terms: [
    {
      id: 'tempo',
      text: 'Tempo 2-1-2',
      label: 'Tempo 2, 1, 2',
      explanation: 'Lower for 2 seconds, pause for 1, lift for 2.',
    },
    { id: 'rest', text: 'Rest 2:00' },
  ],
  cues: ['Brace core before descending', 'Knees track over toes', 'Drive through mid-foot'],
  primaryLabel: 'Start Back Squat',
}

/**
 * Execute's header clock, held still so every capture reads the same: a
 * clock stands still at `pausedAt`. 24:31 of active time.
 */
const CLOCK_START = Date.UTC(2026, 10, 30, 9)
export const EXECUTE_CLOCK = {
  startedAt: CLOCK_START,
  pausedAt: CLOCK_START + (24 * 60 + 31) * 1000,
}

/** The clock past an hour, the widest it reads: 1:02:09. */
export const EXECUTE_CLOCK_PAST_HOUR = {
  startedAt: CLOCK_START,
  pausedAt: CLOCK_START + (62 * 60 + 9) * 1000,
}

/** Set 2 of 4 of the Back Squat is the set in hand, 74 s into a 2:00 rest. */
export const EXECUTE: ExecuteData = {
  liftName: 'Back Squat',
  sets: [
    { number: 1, reps: '6 reps', load: '135 lb', state: 'done' },
    { number: 2, reps: '6 reps', load: '135 lb', state: 'current' },
    { number: 3, reps: '6 reps', load: '135 lb', state: 'upcoming' },
    { number: 4, reps: '6 reps', load: '135 lb', state: 'upcoming' },
  ],
  rest: { elapsed: '1:14', total: '2:00', fraction: 74 / 120 },
  next: { name: 'Trap Bar Deadlift', prescription: '3 × 5 · 185 lb' },
  primaryLabel: 'Log Set',
  queueTab: { value: '1/5', accessibilityLabel: 'Exercises, 1 of 5. Open list to reorder.' },
  canAddSet: true,
}

export const EXECUTE_QUEUE: ExecuteQueueData = {
  summary: '1 of 5 done',
  entries: [
    { id: 'warmup', name: 'Warm-up', meta: 'Done', state: 'done' },
    {
      id: 'back-squat',
      name: 'Back Squat',
      meta: 'Current · Set 2 of 4 · 4 × 6',
      state: 'current',
    },
    {
      id: 'trap-bar-deadlift',
      name: 'Trap Bar Deadlift',
      meta: '3 × 5 · 185 lb',
      state: 'upcoming',
    },
    { id: 'single-leg-rdl', name: 'Single-Leg RDL', meta: '3 × 8 · 30 lb', state: 'upcoming' },
    { id: 'walking-lunge', name: 'Walking Lunge', meta: '3 × 10 · 25 lb', state: 'upcoming' },
    { id: 'plank', name: 'Plank', meta: '3 × 30s', state: 'upcoming' },
  ],
}

/** Set 2, the set in hand: Log Set, and a quiet "Save without logging". */
export const SET_EDIT: SetEditData = {
  title: 'Set 2 · Back Squat',
  reps: 6,
  load: 135,
  loadUnit: 'lb',
  rpe: 7,
  isLogged: false,
  primaryLabel: 'Log Set',
  canSaveWithoutLogging: true,
}

/** The logged lifts' tonnage (sets × reps × load); the plank is a timed hold and moves none. */
const FINISH_TONNAGE = 4 * 6 * 135 + 3 * 5 * 185 + 3 * 8 * 30 + 3 * 10 * 25

export const FINISH: FinishData = {
  subtitle: 'Lower Body Foundation · Wed, Nov 25',
  stats: [
    { value: '45', label: 'min' },
    // The heaviest logged set: Trap Bar Deadlift at 185 lb
    { value: '16', label: 'sets' },
    { value: '185 lb', label: 'top set' },
  ],
  message: 'Every planned set logged. Next up: Power & Conditioning on Fri.',
  logged: [
    { id: 'back-squat', name: 'Back Squat', detail: '4 × 6 · 135 lb', done: true },
    { id: 'trap-bar-deadlift', name: 'Trap Bar Deadlift', detail: '3 × 5 · 185 lb', done: true },
    {
      id: 'single-leg-rdl',
      name: 'Single-Leg Romanian Deadlift',
      detail: '3 × 8 · 30 lb',
      done: true,
    },
    { id: 'walking-lunge', name: 'Walking Lunge', detail: '3 × 10 · 25 lb', done: true },
    { id: 'plank', name: 'Plank', detail: '3 × 30s', done: true },
  ],
  // An everyday mid-week session: opens on volume, week last
  clapDeck: buildFinishClapDeck({
    workoutName: 'Lower Body Foundation',
    setsLogged: 16,
    totalWeightMoved: FINISH_TONNAGE,
    topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
    weekProgress: { completed: 2, total: 3, week: 4, phase: 'GPP' },
  }),
}

/** The same session closing out the week: opens on the week tally. */
export const FINISH_WEEK_COMPLETE: FinishData = {
  ...FINISH,
  message: 'Week 4 locked in. Every planned session complete.',
  clapDeck: buildFinishClapDeck({
    workoutName: 'Lower Body Foundation',
    setsLogged: 16,
    totalWeightMoved: FINISH_TONNAGE,
    topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
    weekProgress: { completed: 3, total: 3, week: 4, phase: 'GPP' },
  }),
}

/** A new Back Squat best, with a distinct Trap Bar Deadlift top set: opens on the PR. */
export const FINISH_PR: FinishData = {
  ...FINISH,
  stats: [
    { value: '45', label: 'min' },
    { value: '16', label: 'sets' },
    { value: '200 lb', label: 'top set' },
  ],
  message: 'New Back Squat best. Next up: Power & Conditioning on Fri.',
  logged: FINISH.logged.map((lift) =>
    lift.id === 'back-squat' ? { ...lift, detail: '4 × 6 · 200 lb' } : lift
  ),
  // 4 × 6 at 200 lb is an estimated 1RM of 240 (Epley, rounded), over a stored 230
  clapDeck: buildFinishClapDeck({
    workoutName: 'Lower Body Foundation',
    setsLogged: 16,
    totalWeightMoved: 4 * 6 * 200 + 3 * 5 * 185 + 3 * 8 * 30 + 3 * 10 * 25,
    topSet: { load: 200, liftName: 'Back Squat' },
    weekProgress: { completed: 3, total: 3, week: 4, phase: 'GPP' },
    newPR: { load: 240, liftName: 'Back Squat', single: false },
  }),
}

/** The dialog a finished block puts over the summary. */
export const FINISH_CHECK_IN_PROMPT = {
  title: 'Your Build phase is over',
  body: 'A 3-step check-in unlocks Train.',
  primaryLabel: 'Start check-in',
  secondaryLabel: "I'll do it later",
} as const

// ─────────────────────────────────────────────────────────────────────────────
// Worst cases, built the way the routes build them
// ─────────────────────────────────────────────────────────────────────────────

/** The longest exercise name in the seed library. */
export const LONGEST_NAME = 'Half-Kneeling Single-Arm Landmine Press with Rotation'

const logged = (reps: number, weight?: number, rpe?: number): SetData => ({
  completed: true,
  skipped: false,
  repsCompleted: reps,
  weight,
  rpe,
})
const open: SetData = { completed: false, skipped: false }

/** A session with every awkward shape in it. */
export const WORST_EXERCISES: PrescribedExercise[] = [
  {
    // The longest name, and no load: the athlete has no 1RM for it
    exerciseId: 'landmine-press',
    sets: 3,
    reps: '8-10',
    restSeconds: 90,
    tempo: '2-0-1-0',
    percentOf1RM: 70,
    exercise: {
      name: LONGEST_NAME,
      tags: ['upper_body', 'rotational_core'],
      equipment: ['barbell', 'landmine'],
      instructions:
        'Set the bar in the landmine and kneel on the knee of the pressing side. Press up and across, letting the ribs turn with the bar. Lower under control.',
    },
  },
  {
    // One set
    exerciseId: 'trap-bar-deadlift',
    sets: 1,
    reps: '5',
    restSeconds: 180,
    targetWeight: 225,
    percentOf1RM: 85,
    exercise: { name: 'Trap Bar Deadlift', tags: ['lower_body'], equipment: ['trap_bar'] },
  },
  {
    // Bodyweight and timed
    exerciseId: 'copenhagen-plank',
    sets: 2,
    reps: '30s',
    restSeconds: 0,
    isBodyweight: true,
    exercise: { name: 'Copenhagen Plank', tags: ['core'], equipment: ['bodyweight'] },
  },
]

/** Nothing logged on the long-named lift: a set with no weight is in hand. */
export const EXECUTE_NO_WEIGHT: ExecuteData = executeData({
  exercises: WORST_EXERCISES,
  position: 0,
  sets: [open, open, open],
  rest: null,
})

/** A bodyweight hold with no load yet: its sets read "30s · Bodyweight". */
export const EXECUTE_BODYWEIGHT: ExecuteData = executeData({
  exercises: WORST_EXERCISES,
  position: 2,
  sets: [open, open],
  rest: null,
})

/** A bodyweight lift by reps, and a timed lift with a load. */
export const SHAPE_EXERCISES: PrescribedExercise[] = [
  {
    exerciseId: 'pull-up',
    sets: 3,
    reps: '8',
    restSeconds: 90,
    isBodyweight: true,
    exercise: {
      name: 'Pull-Up',
      tags: ['upper_body'],
      equipment: ['pull_up_bar'],
      instructions: 'Start from a dead hang. Pull your chest to the bar. Lower all the way down.',
    },
  },
  {
    exerciseId: 'farmers-hold',
    sets: 3,
    reps: '40s',
    restSeconds: 60,
    targetWeight: 70,
    exercise: { name: "Farmer's Hold", tags: ['grip'], equipment: ['dumbbells'] },
  },
]

/** A bodyweight lift by reps: set 1 logged, set 2 in hand ("8 reps · Bodyweight"). */
export const EXECUTE_BODYWEIGHT_REPS: ExecuteData = executeData({
  exercises: SHAPE_EXERCISES,
  position: 0,
  sets: [logged(8), open, open],
  rest: null,
})

/** A timed lift with a load: set 1 logged, set 2 in hand ("40s · 70 lb"), resting. */
export const EXECUTE_TIMED: ExecuteData = executeData({
  exercises: SHAPE_EXERCISES,
  position: 1,
  sets: [logged(40, 70), open, open],
  rest: { elapsedSeconds: 22, totalSeconds: 60, fraction: 22 / 60, done: false },
})

/** A one-set exercise, its one set in hand. */
export const EXECUTE_ONE_SET: ExecuteData = executeData({
  exercises: WORST_EXERCISES,
  position: 1,
  sets: [open],
  rest: null,
})

/** The last lift, every set logged: the button finishes the workout. */
export const EXECUTE_LAST_LIFT_DONE: ExecuteData = executeData({
  exercises: WORST_EXERCISES,
  position: 2,
  sets: [logged(30), logged(30)],
  rest: null,
})

const WORST_COMPLETIONS: ExerciseCompletion[] = [
  {
    exerciseId: 'landmine-press',
    completed: false,
    skipped: false,
    sets: [logged(10, 45, 8), logged(8, 50, 9), open],
  },
  { exerciseId: 'trap-bar-deadlift', completed: false, skipped: false, sets: [open] },
  { exerciseId: 'copenhagen-plank', completed: false, skipped: false, sets: [open, open] },
]

/** A paused session as it reopens: two sets in, back on the lift it was left on. */
export const EXECUTE_PAUSED_SESSION: ExecuteData = executeData({
  exercises: WORST_EXERCISES,
  position: 0,
  sets: WORST_COMPLETIONS[0].sets,
  rest: null,
})

export const EXECUTE_QUEUE_WORST: ExecuteQueueData = executeQueueData({
  exercises: WORST_EXERCISES,
  position: 0,
  completions: WORST_COMPLETIONS,
  hasWarmup: false,
})

/** A set with no weight opens the sheet at 0 lb. */
export const SET_EDIT_NO_WEIGHT: SetEditData = setEditData({
  exercise: WORST_EXERCISES[0],
  sets: [open, open, open],
  setIndex: 0,
})

/** A paused workout on Workout detail: the button resumes it. */
export const WORKOUT_DETAIL_PAUSED: WorkoutDetailData = workoutDetailData({
  name: 'Power & Conditioning',
  phaseWord: 'Sharpen',
  week: 2,
  minutes: 35,
  exercises: WORST_EXERCISES,
  warmupSummary: null,
  primaryLabel: 'Resume Workout',
})

/** A workout from a phase the athlete hasn't reached: nothing to start. */
export const WORKOUT_DETAIL_LOCKED: WorkoutDetailData = workoutDetailData({
  name: 'Power & Conditioning',
  phaseWord: 'Sharpen',
  week: 2,
  minutes: 35,
  exercises: WORST_EXERCISES,
  warmupSummary: '~8 min · 9 exercises',
  notice: {
    text: 'Complete your check-in to unlock Sharpen workouts.',
    actionLabel: 'Take check-in',
  },
  primaryLabel: null,
})

export const EXERCISE_DETAIL_WORST: ExerciseDetailData = exerciseDetailData({
  workoutName: 'Power & Conditioning',
  exercise: WORST_EXERCISES[0],
  primaryLabel: `Start ${LONGEST_NAME}`,
})

/** A finished workout where not everything was logged. */
export const FINISH_PARTIAL: FinishData = finishData({
  workoutName: 'Power & Conditioning',
  now: new Date(2026, 10, 25),
  elapsedSeconds: 31 * 60,
  exercises: WORST_EXERCISES,
  completions: [
    {
      ...WORST_COMPLETIONS[0],
      sets: [logged(10, 45, 8), logged(8, 50, 9), logged(8, 50, 9)],
      completed: true,
    },
    WORST_COMPLETIONS[1],
    {
      ...WORST_COMPLETIONS[2],
      sets: [logged(30), { completed: false, skipped: true }],
      completed: true,
    },
  ],
})

/** The same finished workout, reviewed later. */
export const WORKOUT_REVIEW_PARTIAL: WorkoutReviewData = workoutReviewData({
  name: 'Power & Conditioning',
  completedAt: new Date(2026, 10, 25).getTime(),
  totalDurationSeconds: 31 * 60,
  exercises: [
    {
      exerciseId: 'landmine-press',
      exerciseName: LONGEST_NAME,
      prescribedSets: 3,
      prescribedReps: '8-10',
      sets: [logged(10, 45, 8), logged(8, 50, 9), logged(8, 50, 9)],
    },
    {
      exerciseId: 'trap-bar-deadlift',
      exerciseName: 'Trap Bar Deadlift',
      prescribedSets: 1,
      prescribedReps: '5',
      sets: [open],
    },
    {
      exerciseId: 'copenhagen-plank',
      exerciseName: 'Copenhagen Plank',
      prescribedSets: 2,
      prescribedReps: '30s',
      sets: [logged(30), { completed: false, skipped: true }],
    },
  ],
  plan: WORST_EXERCISES,
})
