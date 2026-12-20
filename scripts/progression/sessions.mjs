/**
 * Replays the session model's schedules, and whole phases of workouts, on the
 * real mutations. Run by `run.sh`; the rules and evidence are in
 * docs/WORKOUT_RULES_EVIDENCE.md.
 *
 * Exits non-zero when the backend stops matching the model, when a rule that
 * holds today breaks, or when a known counterexample stops happening.
 */
import assert from 'node:assert/strict'
import { ConvexHttpClient } from 'convex/browser'
import { anyApi as api } from 'convex/server'
import {
  deviceSchedules,
  initial,
  retrySchedules,
  RULES,
  SET_OF,
  shortest,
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
async function replay(schedule) {
  const { programId, templates, device, read } = await athlete()
  const devices = { A: device(), B: device() }
  const logs = {}
  let model = initial()
  let sessionId
  let blank
  const trace = []
  for (const action of schedule) {
    const [name, op] = action.replace("'", '').split('.')
    const { state, outcome } = step(model, action)
    model = state
    let seen = 'not sent'
    if (outcome !== 'not sent') {
      const client = devices[name]
      if (op === 'save') logs[name] = [...new Set([...logs[name], SET_OF[name]])].sort()
      const send = {
        open: () => client.mutation(startSession, { templateId: templates.W1D1 }),
        save: () =>
          client.mutation(updateProgress, { sessionId, exercises: withSets(blank, logs[name]) }),
        finish: () =>
          client.mutation(completeSession, { sessionId, exercises: withSets(blank, logs[name]) }),
        advance: () => client.mutation(advanceToNextDay, { programId, sessionId }),
      }[op]
      try {
        const result = await send()
        seen = 'ok'
        if (op === 'open') sessionId = result.sessionId
      } catch (error) {
        assert.match(String(error), /in progress|completed or abandoned/, schedule.join(' → '))
        seen = 'rejected'
      }
    }
    const { program, sessions } = await read()
    if (op === 'open' && seen === 'ok') {
      blank ??= sessions[0].exercises
      logs[name] = logged(sessions[0])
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
    trace.push({ action, outcome: seen, broken })
  }
  return trace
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

const finalBreaks = (traces, rule) => traces.filter((trace) => trace.at(-1).broken.includes(rule))
const pass = (text) => console.log(`  holds  ${text}`)
const bug = (text, trace) => console.log(`  BUG    ${text}\n         ${trace}`)
const started = performance.now()

// ── 1. Two devices, one workout ────────────────────────────────────────────
const raced = await mapLimit(deviceSchedules(), replay)
console.log(`\nTwo devices save and finish one workout: ${raced.length} orders, all replayed`)
assert.equal(raced.filter((trace) => trace.some((s) => s.broken.includes('movedTwice'))).length, 0)
pass(`${RULES.movedTwice}: ${raced.length} of ${raced.length}`)
const lost = finalBreaks(raced, 'lostSet')
const lostTrace = shortest(raced, 'lostSet')
assert.deepEqual([lost.length, lostTrace], [30, ['A.open', 'B.open', 'A.save', 'B.save']])
bug(`${RULES.lostSet}: broken in ${lost.length} of ${raced.length}`, lostTrace.join(' → '))

// ── 2. The same request delivered twice ────────────────────────────────────
const retried = await mapLimit(retrySchedules(), replay)
console.log(`\nSave, finish and advance each sent once or twice: ${retried.length} orders`)
assert.equal(finalBreaks(retried, 'lostSet').length, 0)
pass(`${RULES.lostSet}: ${retried.length} of ${retried.length}`)
const single = retried.filter((trace) => !trace.some(({ action }) => action === "A.advance'"))
assert.equal(finalBreaks(single, 'movedTwice').length, 0)
pass(`Repeated saves and finishes don't move the program: ${single.length} of ${single.length}`)
const twice = finalBreaks(retried, 'movedTwice')
assert.equal(twice.length, retried.length - single.length)
bug(
  `${RULES.movedTwice}: broken in all ${twice.length} with a repeated advance`,
  shortest(retried, 'movedTwice').join(' → ')
)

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
  assert.equal(ends.filter(({ status }) => status === 'fulfilled').length, 1)
  const { sessions } = await read()
  assert.equal(sessions.length, 1)
  assert.deepEqual(logged(sessions[0]), [ends.findIndex(({ status }) => status === 'fulfilled')])
}
console.log(`\nTwo starts, then two finishes, sent together: ${ROUNDS} sampled rounds`)
pass('One workout is created, one finish wins, and its sets are the ones stored')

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

// ── 6. The app closes between finish and advance ───────────────────────────
const stranded = await mapLimit(slots, async (_, missed) => {
  const user = await athlete()
  const client = user.device()
  for (const [index, slot] of slots.entries()) {
    await workout(user, client, user.read, nameOf('GPP', slot), index !== missed)
  }
  const pending = async () => (await user.read()).program.reassessmentPendingForPhase
  const before = await pending()
  // Every workout is done, so anything the athlete starts now is a redo
  for (const slot of slots) {
    const session = await workout(user, client, user.read, nameOf('GPP', slot))
    assert.equal(session.redo, true)
  }
  await assert.rejects(checkIn(client, 'move_on'), /No reassessment pending/)
  await assert.rejects(
    client.mutation(startSession, { templateId: user.templates['SPP W1D1'] }),
    /This phase is locked\./
  )
  return before === undefined && (await pending()) === undefined
})
console.log(`\nOne advance lost, at each of the ${slots.length} workouts of a phase`)
assert.deepEqual(
  stranded,
  slots.map(() => true)
)
bug(
  `Finishing every workout opens the check-in: broken in ${stranded.length} of ${stranded.length}`,
  'finish all 8 workouts, 1 advance lost → no check-in; redoing all 8 does not open it; SPP stays locked'
)

const seconds = ((performance.now() - started) / 1000).toFixed(1)
console.log(`\n3 known bugs reproduced, every other check held, ${athletes} athletes, ${seconds}s`)
