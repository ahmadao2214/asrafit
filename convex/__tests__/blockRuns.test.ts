import { at, clock, setup, useClock } from '../../jest/trainingDaysFixture'

// A phase runs again after a Repeat, and all three run again after SSP. Each
// run counts only the workouts begun in it.

useClock()

const W1_AND_W4 = ['W1D1', 'W1D2', 'W1D3', 'W4D1', 'W4D2', 'W4D3'] as const
type Athlete = Awaited<ReturnType<typeof setup>>

/** Train a two-week phase through and take its check-in. Returns the next free day. */
async function finishPhase(s: Athlete, prefix: string, from: number) {
  let day = from
  for (const name of W1_AND_W4) await s.train(prefix + name, day++)
  await s.checkIn(day)
  return day + 1
}

it('a second cycle starts with nothing done, in this phase or the ones to come', async () => {
  const s = await setup(undefined, { weeksPerPhase: 2 })
  let day = 7
  for (const prefix of ['', 'SPP ', 'SSP ']) day = await finishPhase(s, prefix, day)
  expect(await s.cursor()).toBe('GPP 1.1')
  expect((await s.calendar(day)).completedWorkouts).toBe(0)
  expect((await s.shown(day)).filter((w) => w.isCompleted)).toEqual([])

  // Build done again in this cycle stays done once Train begins
  day = await finishPhase(s, '', day)
  expect((await s.lines(day, 'GPP')).every((line) => line.endsWith(' done'))).toBe(true)
  expect((await s.lines(day, 'SPP')).some((line) => line.endsWith(' done'))).toBe(false)
})

it('a workout left open over a Repeat counts for the run it began in, not the new one', async () => {
  const s = await setup(undefined, { weeksPerPhase: 2 })
  for (const [i, name] of W1_AND_W4.entries()) if (name !== 'W1D3') await s.train(name, 7 + i)
  await s.endPhase('GPP')
  const open = await s.start('W1D3', 20)
  await s.checkIn(20, 'repeat')
  clock.now = at(21)
  await s.finish(open.sessionId)
  expect(await s.cursor()).toBe('GPP 1.1')
  expect((await s.lines(21)).filter((line) => line.endsWith(' done'))).toEqual([])
})

it('a level earned at the check-in carries the swaps to the same workouts at that level', async () => {
  const s = await setup(undefined, { weeksPerPhase: 2, otherLevels: ['Novice'] })
  await s.t.run((ctx) => ctx.db.patch(s.programId, { skillLevel: 'Novice' }))
  await s.swap({ W1D1: 'Novice W1D2', W1D2: 'Novice W1D1' })
  // In the swapped order: training them in the plan's own would undo the swap
  const [first, second, ...rest] = W1_AND_W4
  for (const [i, name] of [second, first, ...rest].entries()) await s.train(`Novice ${name}`, 7 + i)
  expect((await s.checkIn(14)).newSkillLevel).toBe('Moderate')
  const override = await s.t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
  expect(override?.slotOverrides.map((o) => o.templateId)).toEqual([
    s.templates['W1D2'],
    s.templates['W1D1'],
  ])
})
