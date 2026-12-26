/**
 * Replays the session model's schedules, and whole phases of workouts, on the
 * real mutations. Run by `run.sh`; the rules and evidence are in
 * docs/WORKOUT_RULES_EVIDENCE.md.
 *
 * Exits non-zero when any transition diverges from the model or breaks a rule.
 */
import assert from 'node:assert/strict'
import { ConvexHttpClient } from 'convex/browser'
import { anyApi as api } from 'convex/server'
import {
  CORRECTION_HOURS,
  deviceSchedules,
  finished,
  initial,
  lateWrite,
  lateWrites,
  retrySchedules,
  RULES,
  SET_OF,
  step,
  violations,
} from './session-model.mjs'

const { CONVEX_SELF_HOSTED_URL: url, CONVEX_SELF_HOSTED_ADMIN_KEY: key } = process.env
assert.equal(new URL(url).hostname, '127.0.0.1')
const admin = new ConvexHttpClient(url)
admin.setAdminAuth(key)
const { startSession, updateProgress, completeSession, pauseSession, resumeSession } =
  api.gppWorkoutSessions
const { touchSession, pauseAbandonedSession } = api.gppWorkoutSessions
const { advanceToNextDay, completeReassessment } = api.userPrograms
const fixture = api.progressionFixture

let athletes = 0
/** An athlete at `week`/`day` of a 4-week, two-day GPP phase, with nothing done. */
async function athlete({ week = 1, day = 1 } = {}) {
  const subject = `session${athletes++}`
  const seeded = { subject, week, day, days: 2, weeks: 4, redo: false, fresh: true }
  const ids = await admin.mutation(fixture.seed, seeded)
  // Each device has its own client: one client queues its own mutations
  const device = () => {
    const client = new ConvexHttpClient(url)
    const email = `${subject}@example.com`
    client.setAdminAuth(key, { subject, issuer: 'https://model.invalid', email })
    return client
  }
  const read = () => admin.query(fixture.inspect, { programId: ids.programId })
  return { ...ids, device, read }
}

const cursor = ({ currentPhase, currentWeek, currentDay }) =>
  `${currentPhase} W${currentWeek}D${currentDay}`
const PHASES = ['GPP', 'SPP', 'SSP']
const slots = [1, 2, 3, 4].flatMap((week) => [1, 2].map((day) => ({ week, day })))
const nameOf = (phase, { week, day }) => `${phase === 'GPP' ? '' : `${phase} `}W${week}D${day}`

const logged = (session) =>
  session.exercises[0].sets.flatMap((set, index) => (set.completed ? [index] : []))
const withSets = (exercises, sets) =>
  exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set, index) =>
      sets.includes(index) ? { completed: true, skipped: false, repsCompleted: 10 + index } : set
    ),
  }))

/** Runs a schedule on the database, checking it against the model after every step. */
async function replay(schedule, baselineDevices = []) {
  const { programId, templates, device, read } = await athlete()
  const devices = { A: device(), B: device() }
  const logs = {}
  const baselines = {}
  let model = initial()
  let sessionId
  let blank

  for (const action of schedule) {
    const [name, op] = action.replace("'", '').split('.')
    const { state, outcome } = step(model, action)
    model = state
    let seen = 'not sent'
    if (outcome !== 'not sent') {
      const client = devices[name]
      if (op === 'save') logs[name] = [...new Set([...logs[name], SET_OF[name]])].sort()
      const exercises = blank && logs[name] ? withSets(blank, logs[name]) : undefined
      const log = {
        sessionId,
        exercises,
        ...(baselineDevices.includes(name) && { baseExercises: baselines[name] }),
      }
      const send = {
        open: () => client.mutation(startSession, { templateId: templates.W1D1 }),
        save: () => client.mutation(updateProgress, log),
        finish: () => client.mutation(completeSession, log),
        advance: () => client.mutation(advanceToNextDay, { programId, sessionId }),
      }[op]
      {
        const result = await send()
        seen = result?.success === false ? 'late' : 'ok'
        if (op === 'open') sessionId = result.sessionId
        if (op === 'save') baselines[name] = exercises
      }
    }
    const { program, sessions } = await read()
    if (op === 'open' && seen === 'ok') {
      blank ??= sessions[0].exercises
      logs[name] = logged(sessions[0])
      baselines[name] = sessions[0].exercises
    }
    const actual = {
      outcome: seen,
      workouts: sessions.length,
      sets: sessions[0] ? logged(sessions[0]) : [],
      status: sessions[0]?.status ?? 'none',
      moved: (program.currentWeek - 1) * 2 + program.currentDay - 1,
    }
    const { sets, status, moved } = model
    const expected = { outcome, workouts: model.status === 'none' ? 0 : 1, sets, status, moved }
    assert.deepEqual(actual, expected, `${schedule.join(' → ')}, after ${action}`)
    // What the devices were told comes from the model; what was kept, from the database
    const broken = violations({ ...actual, acknowledged: model.acknowledged })
    assert.deepEqual(broken, [], `${schedule.join(' → ')}, after ${action}`)
  }
}

async function mapLimit(items, work) {
  const results = []
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  return results
}

const pass = (text) => console.log(`  holds  ${text}`)
const started = performance.now()

// ── 1. Two devices, one workout ────────────────────────────────────────────
const schedules = deviceSchedules()
await mapLimit(schedules, (schedule) => replay(schedule))
await mapLimit(schedules, (schedule) => replay(schedule, ['A', 'B']))
await mapLimit(schedules, (schedule) => replay(schedule, ['A']))
console.log(
  `\nTwo devices save and finish one workout: ${schedules.length} orders each for legacy, baseline, and mixed clients`
)
pass(RULES.movedTwice)
pass(RULES.lostSet)

// ── 2. The same request delivered twice ────────────────────────────────────
const retries = retrySchedules()
await mapLimit(retries, (schedule) => replay(schedule))
await mapLimit(retries, (schedule) => replay(schedule, ['A', 'B']))
console.log(
  `\nSave, finish and advance each sent once or twice: ${retries.length} orders for each client API`
)
pass(RULES.movedTwice)
pass(RULES.lostSet)

// ── 3. Requests in flight at the same moment ───────────────────────────────
const ROUNDS = 20
for (let round = 0; round < ROUNDS; round++) {
  const { templates, device, read } = await athlete()
  const pair = [device(), device()]
  const opened = await Promise.all(
    pair.map((client) => client.mutation(startSession, { templateId: templates.W1D1 }))
  )
  assert.equal(opened[0].sessionId, opened[1].sessionId)
  const { sessionId } = opened[0]
  const [{ exercises }] = (await read()).sessions
  const ends = await Promise.allSettled(
    pair.map((client, index) =>
      client.mutation(completeSession, { sessionId, exercises: withSets(exercises, [index]) })
    )
  )
  assert.deepEqual(ends.map(({ value }) => value?.success).sort(), [false, true])
  const { program, sessions } = await read()
  assert.equal(sessions.length, 1)
  assert.deepEqual(logged(sessions[0]), [0, 1])
  assert.equal(cursor(program), 'GPP W1D2')
}
console.log(`\nTwo starts, then two finishes, sent together: ${ROUNDS} sampled rounds`)
pass('One workout is created, one finish counts, and the sets of both are stored')

// A stale correction conflicts with another device's confirmed edit. A client
// that reconnects from the saved log can intentionally correct it or un-log it.
{
  const { templates, device, read } = await athlete()
  const [a, b] = [device(), device()]
  const { sessionId } = await a.mutation(startSession, { templateId: templates.W1D1 })
  const snapshot = (await b.query(api.gppWorkoutSessions.getById, { sessionId })).exercises
  const edit = (exercises, repsCompleted) =>
    exercises.map((row) => ({
      ...row,
      sets: [{ completed: true, skipped: false, repsCompleted }, ...row.sets.slice(1)],
    }))
  await a.mutation(updateProgress, {
    sessionId,
    exercises: edit(snapshot, 8),
    baseExercises: snapshot,
  })
  await assert.rejects(
    b.mutation(completeSession, {
      sessionId,
      exercises: edit(snapshot, 9),
      baseExercises: snapshot,
    }),
    /WORKOUT_SET_CONFLICT/
  )
  assert.equal((await read()).sessions[0].status, 'in_progress')
  const reconnected = device()
  const previous = (await reconnected.query(api.gppWorkoutSessions.getById, { sessionId }))
    .exercises
  await reconnected.mutation(updateProgress, {
    sessionId,
    exercises: edit(previous, 9),
    baseExercises: previous,
  })
  const finished = await a.mutation(completeSession, {
    sessionId,
    exercises: edit(snapshot, 8),
    baseExercises: edit(snapshot, 8),
  })
  assert.equal(finished.exercises[0].sets[0].repsCompleted, 9)
  const review = await reconnected.query(api.gppWorkoutSessions.getCompletedSessionReview, {
    sessionId,
  })
  assert.equal(review.exercises[0].sets[0].repsCompleted, 9)
  console.log('\nCompeting corrections and reconnect: 1 example trace')
  pass(
    'The conflict keeps the workout open; a fresh correction survives stale Finish and appears in History'
  )
}

// ── A phone that comes back after the finish ───────────────────────────────
{
  const HOURS = [0, CORRECTION_HOURS - 1, CORRECTION_HOURS + 1, 24 * 30]
  const APIS = { updateProgress, completeSession, pauseSession }
  const repsOf = (row) =>
    row.sets.map((set) => (set.completed && !set.skipped ? set.repsCompleted : null))
  const setOf = (set) =>
    set === null
      ? { completed: false, skipped: false }
      : {
          completed: true,
          skipped: false,
          repsCompleted: set.reps,
          ...(set.weight !== undefined && { weight: set.weight }),
        }
  const write = (log, slot, set) =>
    log.map((row) => {
      const sets = [...row.sets]
      while (sets.length < slot) sets.push(setOf(null))
      sets[slot] = setOf(set)
      return { ...row, sets }
    })
  // The limit the app itself shows
  const { templates, device } = await athlete()
  const client = device()
  const { sessionId: shown } = await client.mutation(startSession, { templateId: templates.W1D1 })
  const [{ mostSets, scaledSets: planned }] = (
    await client.query(api.gppWorkoutSessions.getById, { sessionId: shown })
  ).template.exercises
  assert.ok(planned > 2 && mostSets > planned, `${mostSets} sets leave no room for an added one`)
  const [mine, theirs] = finished(planned)

  const traces = lateWrites(planned, mostSets).flatMap((late) =>
    HOURS.flatMap((hours) =>
      Object.keys(APIS).flatMap((name) =>
        (name === 'updateProgress' ? [false, true] : [false]).map((kept) => ({
          late,
          hours,
          name,
          kept,
        }))
      )
    )
  )
  await mapLimit(traces, async ({ late, hours, name, kept }) => {
    const label = `${name}${kept ? ' (kept)' : ''}, ${hours} h after the finish: ${late.name}`
    const user = await athlete()
    const [a, b] = [user.device(), user.device()]
    const { sessionId } = await a.mutation(startSession, { templateId: user.templates.W1D1 })
    const blank = (await user.read()).sessions[0].exercises
    const base = write(blank, 0, { reps: mine })
    await a.mutation(updateProgress, { sessionId, exercises: base, baseExercises: blank })
    await b.mutation(completeSession, {
      sessionId,
      exercises: write(base, 1, { reps: theirs }),
      baseExercises: base,
    })
    await admin.mutation(fixture.age, { sessionId, minutes: hours * 60 })
    const before = await user.read()
    assert.equal(cursor(before.program), 'GPP W1D2', label)
    const args = {
      sessionId,
      exercises: Array.from({ length: late.more ?? 0 }).reduce(
        (log, _, next) =>
          write(log, late.slot + next + 1, { ...late.set, reps: late.set.reps + next + 1 }),
        write(base, late.slot, late.set)
      ),
      baseExercises: base,
      ...(kept && { late: true }),
    }
    const expected = lateWrite(late, hours, planned, mostSets)
    // Twice: the answer to the first may never have come. Only a kept log is sent again as it was
    for (let turn = 0; turn < (kept ? 2 : 1); turn++) {
      const answer = await a.mutation(APIS[name], args)
      assert.equal(answer.success, name === 'updateProgress', `${label}: a second finish`)
      assert.equal(answer.triggerReassessment, undefined, label)
      const { program, sessions } = await user.read()
      const { exercises, ...rest } = sessions[0]
      const { exercises: _, ...was } = before.sessions[0]
      // The finish, its time and length, and the program are what they were
      assert.equal(sessions.length, 1, label)
      assert.deepEqual([rest, program], [was, before.program], label)
      assert.deepEqual(repsOf(exercises[0]), expected.sets, label)
      assert.equal(answer.notKept.length > 0, expected.told, `${label}: what the phone is told`)
      assert.equal(!!answer.tooLate, expected.tooLate, `${label}: the reason`)
    }
  })
  console.log(`\nA phone that comes back after the finish: all ${traces.length} cases`)
  pass('Its sets fill empty places at any time, up to the most the app allows')
  pass(`It corrects its own sets for ${CORRECTION_HOURS} hours, and never the other phone’s`)
  pass('Impossible values are refused, and nothing finishes or moves on twice')
}

// ── 4. Pause, resume and a lost heartbeat ──────────────────────────────────
{
  const { templates, device, read } = await athlete()
  const [a, b] = [device(), device()]
  const { sessionId } = await a.mutation(startSession, { templateId: templates.W1D1 })
  const session = async () => (await read()).sessions[0]
  const { exercises } = await session()
  await a.mutation(pauseSession, { sessionId, exercises: withSets(exercises, [0]) })
  await assert.rejects(b.mutation(startSession, { templateId: templates.W1D2 }), /paused workout/i)
  await admin.mutation(fixture.age, { sessionId, minutes: 30 })
  await b.mutation(resumeSession, { sessionId })
  assert.ok(Math.abs((await session()).pausedSeconds - 1800) <= 5)
  assert.deepEqual(logged(await session()), [0])
  // Just under, then just over, the 15 minutes that count as leaving
  await admin.mutation(fixture.age, { sessionId, minutes: 14 })
  assert.equal((await b.mutation(pauseAbandonedSession, { sessionId })).paused, false)
  await a.mutation(touchSession, { sessionId })
  await admin.mutation(fixture.age, { sessionId, minutes: 14 })
  assert.equal((await b.mutation(pauseAbandonedSession, { sessionId })).paused, false)
  await admin.mutation(fixture.age, { sessionId, minutes: 2 })
  assert.equal((await b.mutation(pauseAbandonedSession, { sessionId })).paused, true)
  assert.equal((await session()).pauseReason, 'left_open')
  assert.equal((await a.mutation(touchSession, { sessionId })).touched, false)
  await a.mutation(completeSession, { sessionId, exercises: withSets(exercises, [0, 1]) })
  const done = await session()
  assert.deepEqual([done.status, logged(done), done.pausedAt], ['completed', [0, 1], undefined])
  console.log('\nPause, resume on another device, lose the heartbeat, finish: 1 example trace')
  pass('Logged sets survive, a paused workout blocks another, 14 min runs on, 16 min pauses')
}

// ── 5. Workout after workout ───────────────────────────────────────────────
async function workout({ programId, templates }, client, read, name, advance = true) {
  const { sessionId } = await client.mutation(startSession, {
    templateId: templates[name],
    skipCascade: true,
  })
  const session = (await read()).sessions.find(({ _id }) => _id === sessionId)
  await client.mutation(completeSession, { sessionId, exercises: withSets(session.exercises, [0]) })
  if (advance) await client.mutation(advanceToNextDay, { programId, sessionId })
  return session
}
const checkIn = (client, decision) =>
  client.mutation(completeReassessment, {
    phaseDifficulty: 'challenging',
    maxesUpdated: false,
    decision,
  })

{
  const user = await athlete()
  const client = user.device()
  let count = 0
  const phase = async (name, repeated = false) => {
    for (const [index, slot] of slots.entries()) {
      const at = cursor((await user.read()).program)
      assert.equal(at, `${name} W${slot.week}D${slot.day}`)
      const session = await workout(user, client, user.read, nameOf(name, slot))
      assert.equal(session.redo, undefined, `${at} was taken for a redo`)
      count++
      const { program } = await user.read()
      const last = index === slots.length - 1
      assert.equal(program.reassessmentPendingForPhase, last ? name : undefined, at)
      if (last) assert.equal(cursor(program), at)
    }
    const after = PHASES[(PHASES.indexOf(name) + 1) % 3]
    if (after !== 'GPP' && !repeated) {
      await assert.rejects(
        client.mutation(startSession, { templateId: user.templates[`${after} W1D1`] }),
        /This phase is locked\./
      )
    }
  }
  await phase('GPP')
  await checkIn(client, 'repeat')
  let { program } = await user.read()
  assert.deepEqual([cursor(program), program.sppUnlockedAt], ['GPP W1D1', undefined])
  for (const name of PHASES) {
    await phase(name)
    await checkIn(client, 'move_on')
  }
  ;({ program } = await user.read())
  assert.deepEqual([cursor(program), program.sppUnlockedAt], ['GPP W1D1', undefined])
  console.log(`\nGPP, GPP repeated, SPP, SSP and back to GPP: ${count} workouts, 1 example plan`)
  pass('Each finish moves one day, and the last of a phase waits for the check-in')
  pass('The next phase stays locked until that check-in, and a repeat unlocks nothing')
}

// ── 6. The app closes between finish and the old advance request ────────────
await mapLimit(slots, async (_, missed) => {
  const user = await athlete()
  const client = user.device()
  for (const [index, slot] of slots.entries()) {
    // A fresh client resumes after the interruption, with no advance replay.
    await workout(
      user,
      index > missed ? user.device() : client,
      user.read,
      nameOf('GPP', slot),
      index !== missed
    )
    const next = slots[Math.min(index + 1, slots.length - 1)]
    const { program } = await user.read()
    assert.equal(cursor(program), `GPP W${next.week}D${next.day}`)
    assert.equal(
      program.reassessmentPendingForPhase,
      index === slots.length - 1 ? 'GPP' : undefined
    )
  }
  const reopened = user.device()
  assert.equal(
    (await reopened.query(api.userPrograms.getReassessmentStatus, {})).pendingForPhase,
    'GPP'
  )
  await assert.rejects(
    reopened.mutation(startSession, { templateId: user.templates['SPP W1D1'] }),
    /This phase is locked\./
  )
  await checkIn(reopened, 'move_on')
  const next = await reopened.mutation(startSession, { templateId: user.templates['SPP W1D1'] })
  assert.ok(next.sessionId)
})
console.log(`\nOne old advance omitted, at each of the ${slots.length} workouts of a phase`)
pass('Each finish advances immediately; after relaunch the check-in opens and unlocks SPP')

const seconds = ((performance.now() - started) / 1000).toFixed(1)
console.log(`\nAll progression and set-log checks passed, ${athletes} athletes, ${seconds}s`)
