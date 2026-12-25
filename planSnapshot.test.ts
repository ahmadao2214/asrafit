// Drives generated plans with no date through the app's own functions and
// writes down a hash of every answer. Run in two checkouts, then compare.
import { createHash } from 'node:crypto'
import { appendFileSync, writeFileSync } from 'node:fs'
import { api, internal } from '../_generated/api'
import { at, clock, dayOf, iso, setup, useClock } from '../../jest/trainingDaysFixture'

const [shard, shards] = (process.env.SHARD ?? '1/1').split('/').map(Number)
const PLANS = Number(process.env.PLANS ?? 60)
const OUT = process.env.OUT!
const PHASES = ['GPP', 'SPP', 'SSP'] as const

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

useClock()
writeFileSync(OUT, '')
console.warn = () => {}

for (let plan = shard - 1; plan < PLANS; plan += shards)
  it(`plan ${plan}`, async () => {
    const next = random(plan * 7919 + 13)
    const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1))
    const someDays = () => {
      const left = [0, 1, 2, 3, 4, 5, 6]
      return Array.from({ length: int(1, 7) }, () => left.splice(int(0, left.length - 1), 1)[0]).sort()
    }
    // 2 to 8 weeks a phase, and plans from before the length was saved
    const weeks = plan % 8 === 7 ? undefined : (plan % 8) + 2
    const s = await setup(undefined, { days: someDays(), start: int(7, 13) })
    await s.t.run(async (ctx) => {
      await ctx.db.patch(s.programId, { weeksPerPhase: weeks })
      for (const template of await ctx.db.query('program_templates').collect())
        await ctx.db.patch(template._id, {
          exercises: template.exercises.map((e) => ({ ...e, sets: 6 })),
        })
    })
    const length = weeks ?? 4
    if (next() < 0.4) await s.swap({ W1D1: 'W2D1', W2D1: 'W1D1' })
    let day = int(7, 13)
    let step = 0

    const note = async (what: string, ask: () => Promise<any>) => {
      let answer: any
      try {
        answer = await ask()
      } catch (error) {
        answer = `refused: ${(error as Error).message}`
      }
      // The only fields the two pull requests add
      if (what === 'calendar' && answer) delete answer.phases
      if (what === 'state' && answer) {
        delete answer.phaseWeeks
        delete answer.targetDate
      }
      const text = JSON.stringify(answer) ?? 'undefined'
      const refused = typeof answer === 'string' ? ' refused' : ''
      const hash = createHash('sha1').update(text).digest('hex').slice(0, 16)
      appendFileSync(OUT, `plan ${plan} length ${weeks ?? 'unsaved'} step ${step} ${what} ${hash}${refused}\n`)
      if (process.env.FULL) appendFileSync(`${OUT}.full`, `${plan} ${step} ${what} ${text}\n`)
      return answer
    }
    const look = async () => {
      const [me, t, now] = [s.me, s.t, dayOf(day)]
      const clerkId = 'clerk_d'
      clock.now = Math.max(clock.now, at(day))
      await note('calendar', () => me.query(api.workoutCalendar.getFullProgramCalendar, now))
      await note('state', () => me.query(api.userPrograms.getCurrentProgramState, {}))
      await note('today', () => me.query(api.scheduleOverrides.getTodayWorkout, now))
      await note('check-in', () => me.query(api.userPrograms.getReassessmentStatus, {}))
      await note('progress', () => me.query(api.userPrograms.getProgressSummary, now))
      await note('history', () => me.query(api.gppWorkoutSessions.getHistoryOutline, { timezoneOffsetMinutes: now.timezoneOffsetMinutes }))
      await note('days', () => me.query(api.trainingDaysChange.previewTrainingDays, { ...now, days: [1, 2, 4, 6] }))
      await note('chat-program', () => t.query(internal.chatHands.readProgram, { clerkId, ...now }))
      await note('chat-schedule', () => t.query(internal.chatPlan.readSchedule, { clerkId, ...now, to: iso(day + 41) }))
      for (const phase of PHASES) {
        await note(`phase-${phase}`, () => me.query(api.scheduleOverrides.getPhaseOverviewWithOverrides, { phase }))
        for (const week of [0, 1, int(1, length), length, length + 1])
          await note(`week-${phase}-${week}`, () => me.query(api.scheduleOverrides.getWeekSchedule, { phase, week }))
      }
      const { currentPhase: phase } = await s.program()
      for (const week of [1, int(1, length), length, length + 1]) {
        const slot = { phase, week, day: int(1, 3) }
        await note(`chat-day-${week}`, () => t.query(internal.chatHands.readDay, { clerkId, ...now, slot }))
        await note(`chat-swap-${week}`, () => t.query(internal.chatHands.previewSwap, { clerkId, slotA: slot, slotB: { ...slot, week: length } } as any))
        // The dose on the workout screen
        const templateWeek = Math.min(week, 4)
        const templateId = s.templates[`${phase === 'GPP' ? '' : `${phase} `}W${templateWeek}D${slot.day}`]
        await note(`dose-${week}`, () => me.query(api.programTemplates.getWorkoutWithScaling, { templateId, ...now, slot }))
        await note(`dose-any-${week}`, () => me.query(api.programTemplates.getWorkoutWithScaling, { templateId, ...now }))
      }
      await note('stored', async () => s.t.run(async (ctx) => [
        await ctx.db.get(s.programId),
        await ctx.db.query('user_schedule_overrides').collect(),
        (await ctx.db.query('gpp_workout_sessions').collect()).map((session) => [session.templateId, session.scalingSnapshot, session.exercises, session.status]),
      ]))
    }
    const trainOne = async () => {
      const workout = await s.today(day)
      if (!workout) return
      clock.now = Math.max(clock.now, at(day))
      const { sessionId } = await s.me.mutation(api.gppWorkoutSessions.startSession, { templateId: workout._id, ...dayOf(day) } as any)
      await s.finish(sessionId)
    }

    await look()
    for (step = 1; step <= 5; step++) {
      const kind = step === 3 ? 'check-in' : ['train', 'move', 'days', 'check-in', 'train'][int(0, 4)]
      day += int(1, 9)
      clock.now = Math.max(clock.now, at(day))
      await note(`do-${kind}`, async () => {
        if (kind === 'train') for (let i = int(1, 5); i > 0; i--, day += 1) await trainOne()
        if (kind === 'move') return s.move(int(1, length), int(1, 3), day + int(0, 12), day)
        if (kind === 'days') {
          const days = someDays()
          const seen: any = await s.me.query(api.trainingDaysChange.previewTrainingDays, { ...dayOf(day), days })
          const answers = seen.preview?.conflicts.map((c: any) => ({ id: c.id, answer: next() < 0.5 ? 'keep' : 'plan' }))
          return s.me.mutation(api.trainingDaysChange.saveTrainingDays, { ...dayOf(day), days, answers, fingerprint: seen.preview?.fingerprint } as any)
        }
        if (kind === 'check-in') {
          await s.endPhase((await s.program()).currentPhase)
          return s.checkIn(day, next() < 0.25 ? 'repeat' : 'move_on')
        }
      })
      await look()
    }
  }, 60_000)
