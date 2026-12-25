import {
  MAX_EXTRA_SETS,
  appendSet,
  canAddSet,
  completionSlotAt,
  dropUnloggedExtras,
  withoutUnloggedExtras,
  formatClock,
  logSet,
  adoptOrderKeepingLift,
  moveUpcoming,
  orderedMainExercises,
  previousSetsFor,
  sessionTotals,
  startExecution,
  warmupExercises,
  warmupMinutes,
  withWarmupRecords,
  type ExerciseCompletion,
} from '../workoutExecution'

const warmup = (id: string) => ({ exerciseId: id, sets: 1, reps: '10', notes: 'Warmup' })
const main = (id: string, sets: number, scaledSets?: number) => ({
  exerciseId: id,
  sets,
  reps: '10',
  scaledSets,
})

// Cat-Cow is the warm-up; Goblet Squat and Romanian Deadlift are the lifts
const template = [warmup('cat_cow'), main('goblet_squat', 6), main('romanian_deadlift', 3)]

const fresh = (n: number) => Array.from({ length: n }, () => ({ completed: false, skipped: false }))
const done = (n: number) =>
  Array.from({ length: n }, () => ({ completed: true, skipped: false, repsCompleted: 10 }))
const record = (
  exerciseId: string,
  sets: ExerciseCompletion['sets'],
  completed = false
): ExerciseCompletion => ({
  exerciseId,
  completed,
  skipped: false,
  sets,
})

describe('startExecution', () => {
  it('a planned equipment skip neither finishes the warm-up nor lands on the skipped lift', () => {
    const skipped = [{ completed: false, skipped: true }]
    const rows = [
      { ...warmup('med_ball'), equipmentSkipped: true },
      warmup('cat_cow'),
      { ...main('sled', 1), equipmentSkipped: true },
      main('lunges', 1),
    ]
    const saved = [
      { ...record('med_ball', skipped, true), skipped: true },
      record('cat_cow', fresh(1)),
      record('sled', skipped, true),
      record('lunges', fresh(1)),
    ]
    expect(startExecution(rows, saved, undefined)).toMatchObject({
      warmupDone: false,
      position: 1,
      hasProgress: false,
    })
    expect(startExecution(rows, saved, undefined, true).warmupDone).toBe(true)
  })

  it('never shows a dropped row, and saves its record back where it was', () => {
    const gone = (id: string) => ({
      ...record(id, [{ completed: false, skipped: true }], true),
      skipped: true,
    })
    const rows = [
      { ...warmup('med_ball'), dropped: true },
      warmup('cat_cow'),
      main('goblet_squat', 1),
      { ...main('sled', 1), dropped: true },
      main('lunges', 1),
    ]
    const saved = [
      gone('med_ball'),
      record('cat_cow', fresh(1)),
      record('goblet_squat', fresh(1)),
      gone('sled'),
      record('lunges', fresh(1)),
    ]
    const started = startExecution(rows, saved, undefined)
    expect(started).toMatchObject({ order: [2, 4], warmupDone: false, hasProgress: false })
    expect(started.completions.map((row) => row.exerciseId)).toEqual(['goblet_squat', 'lunges'])
    expect(warmupExercises(rows).map((row) => row.exerciseId)).toEqual(['cat_cow'])
    expect(orderedMainExercises(rows, []).map((row) => row.exerciseId)).toEqual([
      'goblet_squat',
      'lunges',
    ])

    const logged = [record('goblet_squat', done(1), true), record('lunges', fresh(1))]
    const full = withWarmupRecords(rows, started.warmup, logged)
    expect(full.map((row) => row.exerciseId)).toEqual(rows.map((row) => row.exerciseId))
    expect(full[3]).toEqual(gone('sled'))
    expect(full[4]).toEqual(logged[1])
  })

  it('keeps one completion per main exercise in template order and sets the warm-up aside', () => {
    const start = startExecution(
      template,
      [
        record('cat_cow', [{ completed: true, skipped: true }], true),
        record('goblet_squat', fresh(6)),
        record('romanian_deadlift', fresh(3)),
      ],
      undefined
    )
    expect(start.completions.map((c) => c.exerciseId)).toEqual([
      'goblet_squat',
      'romanian_deadlift',
    ])
    expect(start.order).toEqual([1, 2])
    expect([...(start.warmup?.indices ?? [])]).toEqual([0])
    expect(start.position).toBe(0)
  })

  it("opens at the first unfinished exercise in the athlete's order, not the template's", () => {
    const start = startExecution(
      template,
      [
        record('cat_cow', [{ completed: true, skipped: true }], true),
        record('goblet_squat', fresh(6)),
        record('romanian_deadlift', done(3), true),
      ],
      [2, 1]
    )
    // Romanian Deadlift is first in the order and finished, so Goblet Squat (position 1) is next
    expect(start.position).toBe(1)
    expect(start.hasProgress).toBe(true)
  })

  it('opens at the start when everything is finished', () => {
    const start = startExecution(
      template,
      [record('goblet_squat', done(6), true), record('romanian_deadlift', done(3), true)],
      undefined
    )
    expect(start.position).toBe(0)
  })

  it('matches saved completions back to their exercise by ID when a save was misaligned', () => {
    const start = startExecution(
      template,
      [
        record('cat_cow', [{ completed: true, skipped: true }], true),
        record('romanian_deadlift', fresh(3)),
        record('goblet_squat', fresh(6)),
      ],
      [2, 1]
    )
    expect(start.completions.map((c) => [c.exerciseId, c.sets.length])).toEqual([
      ['goblet_squat', 6],
      ['romanian_deadlift', 3],
    ])
  })

  it('pads or trims the set log to the scaled prescription, never trimming a logged set', () => {
    const scaled = [main('goblet_squat', 6, 4), main('romanian_deadlift', 3, 5)]
    const start = startExecution(
      scaled,
      [record('goblet_squat', [...done(5), ...fresh(1)]), record('romanian_deadlift', done(3))],
      undefined
    )
    // Goblet Squat is now prescribed 4: its 5 logged sets stay, the empty 6th goes
    expect(start.completions.map((c) => c.sets.length)).toEqual([5, 5])
    expect(start.completions[1].sets[4]).toEqual({ completed: false, skipped: false })
  })

  it('starts an exercise with nothing saved from an empty log', () => {
    const start = startExecution(template, [], undefined)
    expect(start.completions.map((c) => c.sets.length)).toEqual([6, 3])
    expect(start.hasProgress).toBe(false)
    // Nothing saved: the warm-up is still ahead
    expect(start.warmup?.completions.has(0)).toBe(false)
    expect(start.warmup?.done).toBe(false)
    expect(start.warmupDone).toBe(false)
  })

  it('keeps the warm-up ahead while its records are open, as a new session saves them', () => {
    const start = startExecution(
      template,
      [
        record('cat_cow', fresh(1)),
        record('goblet_squat', fresh(6)),
        record('romanian_deadlift', fresh(3)),
      ],
      undefined
    )
    expect(start.warmupDone).toBe(false)
    expect(start.warmup?.done).toBe(false)
  })

  it('puts the warm-up behind the athlete once the session is marked started', () => {
    const saved = [
      record('cat_cow', fresh(1)),
      record('goblet_squat', fresh(6)),
      record('romanian_deadlift', fresh(3)),
    ]
    const start = startExecution(template, saved, undefined, true)
    expect(start.hasProgress).toBe(false)
    expect(start.warmupDone).toBe(true)
    expect(start.warmup?.done).toBe(true)
  })

  it("doesn't trust warm-up records an older build saved done from its first autosave", () => {
    const start = startExecution(
      template,
      [
        { ...record('cat_cow', [{ completed: true, skipped: true }], true), skipped: true },
        record('goblet_squat', fresh(6)),
        record('romanian_deadlift', fresh(3)),
      ],
      undefined
    )
    expect(start.warmupDone).toBe(false)
    expect(start.warmup?.done).toBe(false)
  })

  it('puts the warm-up behind the athlete once a lift has a set logged', () => {
    const logged = [{ completed: true, skipped: false }, ...fresh(5)]
    const start = startExecution(
      template,
      [record('goblet_squat', logged), record('romanian_deadlift', fresh(3))],
      undefined
    )
    expect(start.warmupDone).toBe(true)
  })

  it('repairs an order that left a main exercise out', () => {
    // Main-relative positions from an old build: 0 is the warm-up here
    expect(startExecution(template, [], [0, 1]).order).toEqual([1, 2])
  })

  it('takes a legacy session with no template exercises as it is', () => {
    const saved = [record('a', done(2), true), record('b', fresh(2))]
    const start = startExecution(undefined, saved, undefined)
    expect(start).toMatchObject({ order: [], position: 1, warmup: null, hasProgress: true })
    expect(start.completions).toEqual(saved)
  })
})

describe('completionSlotAt', () => {
  it("reads a position through the order to the exercise's own slot", () => {
    expect(completionSlotAt([2, 1], template, 0)).toBe(1)
    expect(completionSlotAt([2, 1], template, 1)).toBe(0)
  })

  it('has no slot past the end of the order', () => {
    expect(completionSlotAt([2, 1], template, 2)).toBeUndefined()
  })

  it('uses the position itself when there is no order', () => {
    expect(completionSlotAt([], template, 1)).toBe(1)
  })
})

describe('withWarmupRecords', () => {
  it('puts the warm-up records back so the save lines up with the template', () => {
    const start = startExecution(template, [], undefined)
    const full = withWarmupRecords(template, start.warmup, start.completions)
    expect(full.map((c) => c.exerciseId)).toEqual(['cat_cow', 'goblet_squat', 'romanian_deadlift'])
    // Not done yet: written open, as the session started it
    expect(full[0]).toMatchObject({ completed: false, skipped: false })
  })

  it('writes the warm-up completed and skipped once it is done', () => {
    const start = startExecution(
      template,
      [record('cat_cow', fresh(1)), record('goblet_squat', fresh(6))],
      undefined
    )
    const full = withWarmupRecords(template, { ...start.warmup!, done: true }, start.completions)
    expect(full[0]).toMatchObject({ exerciseId: 'cat_cow', completed: true, skipped: true })
  })

  it('keeps an explicit skip through saves without a start marker or any lift progress', () => {
    const start = startExecution(template, [], undefined)
    const saved = withWarmupRecords(
      template,
      { ...start.warmup!, done: true, skipped: true },
      start.completions
    )
    expect(saved[0]).toMatchObject({
      completed: true,
      skipped: true,
      sets: [{ completed: false, skipped: true }],
    })
    const resumed = startExecution(template, saved, undefined)
    expect(resumed.warmupDone).toBe(true)
    expect(resumed.hasProgress).toBe(false)
    expect(withWarmupRecords(template, resumed.warmup, resumed.completions)).toEqual(saved)
  })

  it('sends the main completions alone when the template has no warm-up', () => {
    const lifts = [main('goblet_squat', 2), main('romanian_deadlift', 2)]
    const start = startExecution(lifts, [], undefined)
    expect(withWarmupRecords(lifts, start.warmup, start.completions)).toEqual(start.completions)
  })
})

describe('logSet', () => {
  const log = [record('goblet_squat', fresh(2)), record('romanian_deadlift', fresh(1))]

  it('writes the set and leaves the exercise open while a set is left', () => {
    const next = logSet(log, 0, 0, { completed: true, skipped: false, repsCompleted: 10 })
    expect(next[0].sets[0]).toEqual({ completed: true, skipped: false, repsCompleted: 10 })
    expect(next[0].completed).toBe(false)
    expect(log[0].sets[0].completed).toBe(false)
  })

  it('completes the exercise on its last set, and a skipped set counts', () => {
    const one = logSet(log, 0, 0, { completed: true, skipped: false })
    const two = logSet(one, 0, 1, { completed: false, skipped: true })
    expect(two[0].completed).toBe(true)
  })

  it('completes a one-set exercise with its one set', () => {
    expect(logSet(log, 1, 0, { completed: true, skipped: false })[1].completed).toBe(true)
  })

  it('reopens the exercise when a set is unlogged', () => {
    const finished = logSet(log, 1, 0, { completed: true, skipped: false })
    expect(logSet(finished, 1, 0, { completed: false, skipped: false })[1].completed).toBe(false)
  })

  it('changes nothing for a slot that does not exist', () => {
    expect(logSet(log, undefined, 0, { completed: true, skipped: false })).toBe(log)
    expect(logSet(log, 5, 0, { completed: true, skipped: false })).toBe(log)
  })
})

describe('moveUpcoming', () => {
  const order = [1, 2, 3, 4]

  it('moves an upcoming exercise', () => {
    expect(moveUpcoming(order, 3, 1, 0)).toEqual([1, 4, 2, 3])
  })

  it('never moves the current exercise or anything before it', () => {
    expect(moveUpcoming(order, 1, 2, 1)).toBe(order)
    expect(moveUpcoming(order, 2, 1, 1)).toBe(order)
    expect(moveUpcoming(order, 0, 3, 1)).toBe(order)
  })

  it('ignores positions outside the order', () => {
    expect(moveUpcoming(order, 4, 2, 0)).toBe(order)
    expect(moveUpcoming(order, 2, 9, 0)).toBe(order)
    expect(moveUpcoming(order, -1, 2, -2)).toBe(order)
  })
})

describe('orderedMainExercises and warmupExercises', () => {
  it("lists the main exercises in the athlete's order", () => {
    expect(orderedMainExercises(template, [2, 1]).map((e) => e.exerciseId)).toEqual([
      'romanian_deadlift',
      'goblet_squat',
    ])
  })

  it("falls back to the template's main exercises, and drops stale indices", () => {
    expect(orderedMainExercises(template, []).map((e) => e.exerciseId)).toEqual([
      'goblet_squat',
      'romanian_deadlift',
    ])
    expect(orderedMainExercises(template, [2, 9, 0]).map((e) => e.exerciseId)).toEqual([
      'romanian_deadlift',
    ])
  })

  it('lists the warm-up steps', () => {
    expect(warmupExercises(template).map((e) => e.exerciseId)).toEqual(['cat_cow'])
  })
})

describe('warmupMinutes', () => {
  const phases = [
    { phase: 'mobility', durationMin: 2.5 },
    { phase: 'movement_prep', durationMin: 2 },
    { phase: 'power_primer', durationMin: 3 },
  ]

  it('adds each phase once, however many steps share it', () => {
    expect(
      warmupMinutes(
        [
          { warmupPhase: 'mobility' },
          { warmupPhase: 'mobility' },
          { warmupPhase: 'movement_prep' },
        ],
        phases
      )
    ).toBe(5)
  })

  it('is zero with no steps, and for steps that carry no phase', () => {
    expect(warmupMinutes([], phases)).toBe(0)
    expect(warmupMinutes([{}], phases)).toBe(0)
  })
})

describe('formatClock', () => {
  it('reads minutes and padded seconds', () => {
    expect([0, 9, 74, 600, 3725].map(formatClock)).toEqual([
      '0:00',
      '0:09',
      '1:14',
      '10:00',
      '62:05',
    ])
  })
})

describe('sessionTotals', () => {
  it('counts finished exercises and the sets actually done, not the skipped ones', () => {
    const log = [
      record(
        'a',
        [
          { completed: true, skipped: false },
          { completed: false, skipped: true },
        ],
        true
      ),
      record('b', [
        { completed: true, skipped: false },
        { completed: false, skipped: false },
      ]),
    ]
    expect(sessionTotals(log)).toEqual({ exercisesCompleted: 1, setsLogged: 2 })
  })
})

describe('previousSetsFor', () => {
  const last = [
    {
      exerciseId: 'goblet_squat',
      sets: [{ repsCompleted: 10, weight: 35, completed: true, skipped: false, rpe: 7 }],
    },
  ]

  it('finds the sets logged last time, without the extra fields', () => {
    expect(previousSetsFor(last, 'goblet_squat')).toEqual([
      { repsCompleted: 10, weight: 35, completed: true, skipped: false },
    ])
  })

  it('is undefined with no last session or no match', () => {
    expect(previousSetsFor(undefined, 'goblet_squat')).toBeUndefined()
    expect(previousSetsFor(last, 'plank')).toBeUndefined()
    expect(previousSetsFor(last, undefined)).toBeUndefined()
  })
})

describe('extra sets ("+ Add set")', () => {
  it('appends an open set, and the lift is no longer completed', () => {
    const log = [record('goblet_squat', done(3), true)]
    const added = appendSet(log, 0, { completed: false, skipped: false, weight: 45 }, 3)
    expect(added[0].sets).toHaveLength(4)
    expect(added[0].sets[3]).toEqual({ completed: false, skipped: false, weight: 45 })
    expect(added[0].completed).toBe(false)
    expect(appendSet(log, 1, { completed: false, skipped: false }, 3)).toBe(log)
  })

  it(`stops at ${MAX_EXTRA_SETS} extra sets`, () => {
    expect(canAddSet(3 + MAX_EXTRA_SETS - 1, 3)).toBe(true)
    expect(canAddSet(3 + MAX_EXTRA_SETS, 3)).toBe(false)
    const full = [record('goblet_squat', fresh(3 + MAX_EXTRA_SETS))]
    expect(appendSet(full, 0, { completed: false, skipped: false }, 3)).toBe(full)
  })

  it('drops an added set left unlogged, and the lift reads completed again', () => {
    const lift = record('goblet_squat', [...done(3), ...fresh(1)])
    expect(withoutUnloggedExtras(lift, 3)).toEqual({ ...lift, sets: done(3), completed: true })
    // A logged extra stays; prescribed sets are never dropped
    const loggedExtra = record('goblet_squat', [...done(4), ...fresh(1)])
    expect(withoutUnloggedExtras(loggedExtra, 3).sets).toEqual(done(4))
    const partial = record('goblet_squat', [...done(1), ...fresh(2)])
    expect(withoutUnloggedExtras(partial, 3)).toBe(partial)
    expect(withoutUnloggedExtras(lift, undefined)).toBe(lift)
  })

  it('drops them on every lift but the one in hand', () => {
    const log = [
      record('goblet_squat', [...done(3), ...fresh(1)]),
      record('romanian_deadlift', [...done(2), ...fresh(1)]),
    ]
    const dropped = dropUnloggedExtras(log, [3, 2], 1)
    expect(dropped.map((c) => c.sets.length)).toEqual([3, 3])
    expect(dropped[1]).toBe(log[1])
    const clean = dropUnloggedExtras(dropped, [3, 2], 1)
    expect(clean).toBe(dropped)
  })
})

describe('adoptOrderKeepingLift', () => {
  it('keeps the lift in hand wherever the new order puts it', () => {
    expect(adoptOrderKeepingLift([1, 2, 3], 1, [3, 1, 2])).toEqual({
      order: [3, 1, 2],
      position: 2,
    })
  })

  it('keeps the position when the lift in hand is unknown', () => {
    expect(adoptOrderKeepingLift([], 1, [3, 1, 2])).toEqual({
      order: [3, 1, 2],
      position: 1,
    })
  })

  it('takes nothing from an empty order', () => {
    expect(adoptOrderKeepingLift([1, 2], 0, [])).toBeNull()
  })
})
