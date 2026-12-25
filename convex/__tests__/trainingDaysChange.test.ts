import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { isoDate } from '../athleteClock'
import { slotKey, type SlotRef } from '../blockCompletion'
import { mapUserWeekToTemplateWeek } from '../weekMapping'
import { applyWorkoutSwap } from '../scheduleOverrides'
import { trainingSchedule, type Phase, type WorkoutSlot } from '../trainingDays'
import {
  planTrainingDaysChange,
  type ChangeInput,
  type ConflictChoice,
} from '../trainingDaysChange'
import {
  at,
  clock,
  dayOf,
  FOUR_FROM_WEEK_3,
  iso,
  set,
  setup,
  useClock,
  WEEKS_1_AND_2,
  WEEKS_3_AND_4,
} from '../../jest/trainingDaysFixture'

useClock()

/**
 * Seeds each random test tries. Few by default, since the whole suite has a
 * time limit on CI. After changing convex/trainingDaysChange.ts, run more:
 * `TRAINING_DAYS_SEEDS=20 bun run test:unit -- trainingDaysChange`
 */
const SEEDS = Number(process.env.TRAINING_DAYS_SEEDS ?? 1)

const ALL_CHOICES = Array.from({ length: 127 }, (_, i) =>
  [0, 1, 2, 3, 4, 5, 6].filter((day) => (i + 1) & (1 << day))
)
/** Repeatable random numbers from 0 to `below`. */
const random = (seed: number) => (below: number) => {
  seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9
  return ((seed ^ (seed >>> 12)) >>> 0) % below
}
const weekday = (day: number) => new Date(at(day)).getDay()

// ─────────────────────────────────────────────────────────────────────────────
// THE CALCULATION
// ─────────────────────────────────────────────────────────────────────────────

const template = (name: string) => name as Id<'program_templates'>
/** An athlete on Monday, Wednesday and Friday who finished week 1 of four. */
const input = (over: Partial<ChangeInput> = {}, start = 7): ChangeInput => {
  const base: ChangeInput = {
    program: {
      _id: 'program' as Id<'user_programs'>,
      currentPhase: 'GPP',
      currentWeek: 2,
      currentDay: 1,
      createdAt: at(start, 9),
      phaseStartDate: at(start, 9),
      weeksPerPhase: 4,
    },
    intake: { preferredTrainingDaysPerWeek: 3, selectedTrainingDays: [1, 3, 5] },
    days: [1, 3, 5],
    answers: [],
    today: iso(start + 8),
    isDone: (slot) => slot.phase === 'GPP' && slot.week === 1 && slot.day <= 3,
    finishedWeeks: new Set([1]),
    openWeeks: new Set(),
    defaultAt: (slot) => ({ templateId: template(slotKey(slot)), name: slotKey(slot) }),
    workoutById: (id) => ({ templateId: id, name: id }),
    activeSwaps: over.slotOverrides ?? [],
    slotOverrides: [],
    dateOverrides: [],
  }
  return { ...base, ...over }
}
/** The program and its overrides once the plan is saved. */
const written = (before: ChangeInput) => {
  const { write } = planTrainingDaysChange(before)
  const overrides = write && 'overrides' in write ? write.overrides : undefined
  return {
    schedule: trainingSchedule({ ...before.program, ...write?.program }, before.intake),
    slotOverrides: overrides?.slotOverrides ?? before.slotOverrides,
    dateOverrides: overrides?.dateOverrides ?? before.dateOverrides,
  }
}

describe('every choice of days', () => {
  // A plan from Monday the 7th; one from Thursday the 10th, whose weeks run Fri, Mon, Wed
  it.each([
    ['Monday', 7, 21],
    ['Thursday', 10, 25],
  ])('all 127, from a %s: the right workouts, dates and totals', (_, start, week3) => {
    const wrong: string[] = []
    for (const days of ALL_CHOICES) {
      const plan = input({ days }, start)
      const { preview } = planTrainingDaysChange(plan)
      const check = (what: string, got: unknown, want: unknown) => {
        if (JSON.stringify(got) !== JSON.stringify(want))
          wrong.push(`${days} ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`)
      }
      // Every date of the last two weeks, day by day
      const dates = Array.from({ length: 14 }, (_, i) => week3 + i).filter((d) =>
        days.includes(weekday(d))
      )
      const first = dates.slice(0, days.length)
      const old = Array.from({ length: 7 }, (_, i) => week3 + i).filter((d) =>
        [1, 3, 5].includes(weekday(d))
      )
      check('first week', preview.firstWeek, {
        phase: 'GPP',
        week: 3,
        startDate: iso(week3),
        endDate: iso(week3 + 6),
      })
      check(
        'workouts',
        preview.workouts.map((w) => [w.name, w.date, w.weekday, w.chosenDay, w.change]),
        first.map((d, i) => [
          `GPP-3-${i + 1}`,
          iso(d),
          weekday(d),
          weekday(d),
          i > 2 ? 'added' : old[i] === d ? 'unchanged' : 'moved',
        ])
      )
      check(
        'was',
        preview.workouts.map((w) => w.previousWeekday),
        first.map((d, i) => (i > 2 || old[i] === d ? null : weekday(old[i])))
      )
      check(
        'leaving',
        preview.leaving.map((w) => [w.name, w.date]),
        old.slice(days.length).map((d, i) => [`GPP-3-${days.length + i + 1}`, iso(d)])
      )
      check('a week', preview.workoutsPerWeek, days.length)
      check('phase', preview.phaseTotal, {
        workouts: 6 + 2 * days.length,
        endDate: iso(dates[dates.length - 1]),
      })
      check('unchanged', preview.unchanged, days.join() === '1,3,5')
      check('conflicts', preview.conflicts, [])
      // What is saved says the same, and leaves weeks 1 and 2 alone
      const after = written(plan).schedule
      const before = trainingSchedule(plan.program, plan.intake)
      const on = (schedule: typeof after, slots: WorkoutSlot[]) =>
        slots.map((slot) => `${slotKey(slot)} ${isoDate(schedule.dateOf(slot))}`)
      const build = after.slots.filter((s) => s.phase === 'GPP')
      check('past', on(after, build.slice(0, 6)), on(before, before.slots.slice(0, 6)))
      check(
        'saved',
        build.slice(6).map((s) => isoDate(after.dateOf(s))),
        dates.map(iso)
      )
      check('later phases', after.slots.length, 6 + 10 * days.length)
    }
    expect(wrong).toEqual([])
  })

  it('all 127 in a phase’s last week: the next phase’s workouts, with no dates', () => {
    const last = { currentPhase: 'GPP' as const, currentWeek: 4, currentDay: 1 }
    const wrong: string[] = []
    for (const days of ALL_CHOICES) {
      const plan = input({ days, today: iso(28), finishedWeeks: new Set([1, 2, 3]) })
      plan.program = { ...plan.program, ...last }
      const { preview, write } = planTrainingDaysChange(plan)
      const ok =
        preview.waitsForCheckIn &&
        preview.firstWeek.phase === 'SPP' &&
        preview.firstWeek.startDate === null &&
        preview.workouts.length === days.length &&
        preview.workouts.every((w, i) => w.name === `SPP-1-${i + 1}` && w.date === null) &&
        // The week after the phase starts on a Monday
        preview.workouts.map((w) => w.chosenDay).join() ===
          [...days.filter((d) => d > 0), ...days.filter((d) => d === 0)].join() &&
        preview.leaving.length === Math.max(0, 3 - days.length) &&
        preview.phaseTotal.workouts === 4 * days.length &&
        preview.phaseTotal.endDate === null
      const same = days.join() === '1,3,5'
      const saves = JSON.stringify(write) === JSON.stringify({ program: { nextPhaseDays: days } })
      if (!ok || (same ? write !== null : !saves)) wrong.push(days.join())
    }
    expect(wrong).toEqual([])
  })
})

describe('moves and swaps under any choice', () => {
  it('the phase ends with the last workout, also when an earlier week moved it there', () => {
    // Week 3 runs Fri 25, Mon 28, Wed 30; week 4 has only Friday, February 1
    const plan = input({ days: [5], today: iso(25), finishedWeeks: new Set([1, 2]) }, 10)
    plan.program = { ...plan.program, currentWeek: 3 }
    const { preview } = planTrainingDaysChange(plan)
    expect(preview).toMatchObject({ firstWeek: { week: 4 }, phaseTotal: { endDate: iso(32) } })
    plan.dateOverrides = [{ phase: 'GPP', week: 3, day: 3, dateISO: iso(33) }]
    const moved = planTrainingDaysChange(plan).preview
    expect(moved.phaseTotal.endDate).toBe(iso(33))
    expect(moved.fingerprint).not.toBe(preview.fingerprint)
  })

  it('gives no workout the free day before the athlete’s date', () => {
    // The date is Monday the 35th, a week after week 4 starts. A workout of week 3
    // that is still open was moved into it.
    for (let to = 28; to <= 33; to++) {
      const plan = input({
        days: [0, 1, 2, 3, 4, 5, 6],
        today: iso(27),
        dateOverrides: [{ phase: 'GPP', week: 3, day: 3, dateISO: iso(to) }],
        isDone: (slot) => slot.week < 3 || (slot.week === 3 && slot.day < 3),
        finishedWeeks: new Set([1, 2, 3]),
      })
      Object.assign(plan.program, {
        currentWeek: 3,
        currentDay: 3,
        weekPlan: { GPP: [1, 2, 3, 4], SPP: [], SSP: [] },
        targetDate: iso(35),
      })
      const { schedule, dateOverrides } = written(plan)
      const moved = new Map(dateOverrides.map((o) => [slotKey(o), o.dateISO]))
      const dates = schedule.slots
        .filter((slot) => slot.week === 4)
        .map((slot) => moved.get(slotKey(slot)) ?? isoDate(schedule.dateOf(slot)))
      expect(dates).toHaveLength(6)
      expect(dates.filter((date) => date >= iso(34))).toEqual([])
    }
  })

  it('finds the last free date when two workouts of a full week traded theirs', () => {
    const move = (week: number, day: number, to: number) => ({
      phase: 'GPP' as const,
      week,
      day,
      dateISO: iso(to),
    })
    // Week 3 runs from Friday the 25th. One workout of week 2 is on the 26th
    // and one of week 4 on the 29th, so week 3 has no date left for its second
    const plan = input(
      {
        days: [0, 1, 3, 4, 5, 6],
        dateOverrides: [move(2, 3, 26), move(3, 1, 27), move(3, 3, 25), move(4, 1, 29)],
      },
      10
    )
    const conflicts = planTrainingDaysChange(plan).preview.conflicts
    plan.answers = conflicts.map(({ id }) => ({ id, answer: 'keep' as const }))
    const { schedule, dateOverrides } = written(plan)
    const moved = new Map(dateOverrides.map((o) => [slotKey(o), o.dateISO]))
    const dates = schedule.slots
      .filter((slot) => slot.phase === 'GPP' && !plan.isDone(slot))
      .map((slot) => moved.get(slotKey(slot)) ?? isoDate(schedule.dateOf(slot)))
    expect(new Set(dates).size).toBe(dates.length)
    expect(moved.get('GPP-3-2')).toBe(iso(32))
  })

  it('100 plans and more: whole weeks, on free dates', () => {
    const wrong = new Set<string>()
    let asked = 0
    for (let seed = 1; seed <= 100 * SEEDS; seed++) {
      const pick = random(seed)
      const start = pick(2) ? 7 : 10
      const days = ALL_CHOICES[pick(127)]
      const answer: ConflictChoice = pick(2) ? 'keep' : 'plan'
      const oldDays = ALL_CHOICES[pick(127)]
      const intake = { preferredTrainingDaysPerWeek: 0, selectedTrainingDays: oldDays }
      const base = input({ days, intake }, start)
      base.isDone = (slot) => slot.phase === 'GPP' && slot.week === 1 && slot.day <= oldDays.length
      const before = trainingSchedule(base.program, intake)
      const build = before.slots.filter((s) => s.phase === 'GPP' && s.week > 1)
      // Swaps and moves the way Program makes them: two places trade
      const holds = new Map(build.map((s) => [slotKey(s), slotKey(s)]))
      const on = new Map(build.map((s) => [slotKey(s), isoDate(before.dateOf(s))]))
      const trade = (map: Map<string, string>, a: string, b: string) => {
        const [x, y] = [map.get(a)!, map.get(b)!]
        map.set(a, y).set(b, x)
      }
      for (let i = pick(3); i > 0; i--)
        trade(holds, slotKey(build[pick(build.length)]), slotKey(build[pick(build.length)]))
      for (let i = pick(4); i > 0; i--) {
        const slot = slotKey(build[pick(build.length)])
        const from = on.get(slot)!
        const d = new Date(`${from}T12:00`)
        // Any day of its week, or of one up to three weeks away
        d.setDate(d.getDate() - d.getDay() + pick(7) + (pick(2) ? 7 * (pick(7) - 3) : 0))
        const to = isoDate(d)
        if (to <= base.today) continue
        const other = [...on].find(([, date]) => date === to)?.[0]
        // A missed workout can't trade
        if (other && from < base.today) continue
        if (other) trade(on, slot, other)
        else on.set(slot, to)
      }
      const slotOf = (key: string): WorkoutSlot => {
        const [phase, week, day] = key.split('-')
        return { phase: phase as Phase, week: Number(week), day: Number(day) }
      }
      base.slotOverrides = [...holds]
        .filter(([key, id]) => key !== id)
        .map(([key, id]) => ({ ...slotOf(key), templateId: template(id) }))
      base.activeSwaps = base.slotOverrides
      base.dateOverrides = [...on]
        .filter(([key, date]) => isoDate(before.dateOf(slotOf(key))) !== date)
        .map(([key, dateISO]) => ({ ...slotOf(key), dateISO }))

      // Answer the first question until none are left
      const plan = { ...base, answers: [] as ChangeInput['answers'] }
      let { preview } = planTrainingDaysChange(plan)
      if (preview.waitsForCheckIn) continue
      const print = preview.fingerprint
      // What each answered week was said to hold, by day
      const said = new Map<number, Map<number, { templateId: string; date: string }>>()
      for (let round = 0; preview.conflicts.length > 0; round++) {
        asked++
        const [question, ...rest] = preview.conflicts
        if (rest.some((c) => c.week <= question.week)) wrong.add(`${seed}: not soonest first`)
        // Both kinds of answers, mixed
        const chosen = round === 0 ? answer : pick(2) ? 'keep' : 'plan'
        plan.answers = [...plan.answers, { id: question.id, answer: chosen }]
        const { week, otherWeeks } = question.answers.find((a) => a.answer === chosen)!
        // A later answer can free a date in a week already answered, and says so
        for (const other of otherWeeks) {
          const was = said.get(other.week)?.get(other.day)
          if (was && was.templateId !== other.templateId)
            wrong.add(`${seed}: an answer changed the workouts of week ${other.week}`)
          said.get(other.week)?.set(other.day, other)
        }
        said.set(question.week, new Map(week.map((w) => [w.day, w])))
        preview = planTrainingDaysChange(plan).preview
        if (preview.fingerprint !== print) wrong.add(`${seed}: an answer moved the fingerprint`)
        if (round > 4) {
          wrong.add(`${seed}: keeps asking`)
          break
        }
      }
      const first = preview.firstWeek.week
      const after = written(plan)
      const moves = new Map(after.dateOverrides.map((o) => [slotKey(o), o.dateISO]))
      const swaps = new Map(after.slotOverrides.map((o) => [slotKey(o), String(o.templateId)]))
      const place = after.schedule.slots
        .filter((s) => s.phase === 'GPP' && s.week > 1)
        .map((s) => ({
          week: s.week,
          date: moves.get(slotKey(s)) ?? isoDate(after.schedule.dateOf(s)),
          workout: swaps.get(slotKey(s)) ?? slotKey(s),
        }))
      const earlier = <T extends { week: number }>(list: readonly T[]) =>
        JSON.stringify(list.filter((o) => o.week < first))
      if (
        earlier(after.dateOverrides) !== earlier(base.dateOverrides) ||
        earlier(after.slotOverrides) !== earlier(base.slotOverrides)
      )
        wrong.add(`${seed}: an earlier week changed`)
      for (let week = first; week <= 4; week++) {
        const inWeek = place.filter((p) => p.week === week)
        if (inWeek.length !== days.length) wrong.add(`${seed}: week ${week} count`)
        const got = inWeek.map((p) => `${p.date} ${p.workout}`).sort()
        const answered = said.get(week)
        const want = [...(answered?.values() ?? [])].map((w) => `${w.date} ${w.templateId}`)
        if (answered && want.sort().join() !== got.join())
          wrong.add(`${seed}: week ${week} isn't what its answer said`)
        if (new Set(inWeek.map((p) => p.workout)).size !== inWeek.length)
          wrong.add(`${seed}: week ${week} has a workout twice`)
      }
      // One the athlete moved onto today themselves stays there
      const chosen = new Set(base.dateOverrides.map((o) => `${o.week} ${o.dateISO}`))
      if (
        place.some(
          (p) => p.week >= first && p.date <= base.today && !chosen.has(`${p.week} ${p.date}`)
        )
      )
        wrong.add(`${seed}: a new workout in the past`)
      const open = place.filter((p) => p.week > 1)
      if (new Set(open.map((p) => p.date)).size !== open.length) wrong.add(`${seed}: a shared date`)
      if (
        preview.exceptions.some(
          (e) => !place.some((p) => p.workout === e.templateId && p.date === e.date)
        )
      )
        wrong.add(`${seed}: an exception that isn't on the calendar`)
      // Saved, there is nothing left to do
      const again = planTrainingDaysChange({
        ...plan,
        answers: [],
        program: { ...plan.program, ...planTrainingDaysChange(plan).write?.program },
        slotOverrides: after.slotOverrides,
        activeSwaps: after.slotOverrides,
        dateOverrides: after.dateOverrides,
      })
      if (again.write !== null) wrong.add(`${seed}: a second save writes`)
    }
    expect([...wrong]).toEqual([])
    expect(asked).toBeGreaterThan(30 * SEEDS)
  })
})

describe('an answer changes only what it was asked about', () => {
  it.each([4, 5, 8])('swaps and moves in %i weeks', (weeksPerPhase) => {
    const wrong = new Set<string>()
    let undone = 0
    for (let seed = 1; seed <= 8 * SEEDS; seed++) {
      const pick = random(seed)
      const days = ALL_CHOICES[pick(127)]
      const oldDays = ALL_CHOICES[pick(127)]
      const intake = { preferredTrainingDaysPerWeek: 0, selectedTrainingDays: oldDays }
      const base = input({ days, intake, today: iso(7), isDone: () => false }, pick(2) ? 7 : 10)
      base.finishedWeeks = new Set([1])
      base.program = { ...base.program, weeksPerPhase }
      // As in the catalog, weeks of a longer phase repeat a template week
      const own = (slot: SlotRef) =>
        slotKey({ ...slot, week: mapUserWeekToTemplateWeek(slot.week, weeksPerPhase) })
      base.defaultAt = (slot) => ({ templateId: template(own(slot)), name: own(slot) })
      const before = trainingSchedule(base.program, intake)
      const build = before.slots.filter((s) => s.phase === 'GPP' && s.week > 1)
      const free = [...build]
      const take = () => free.splice(pick(free.length), 1)[0]
      const pairs: [WorkoutSlot, WorkoutSlot][] = []
      const kinds = new Set<string>()
      for (let i = 1 + pick(4); i > 0 && free.length > 1; i--) {
        const pair: [WorkoutSlot, WorkoutSlot] = [take(), take()]
        // Two trades of the same two workouts can't be told apart
        const kind = pair.map(own).sort().join()
        if (own(pair[0]) === own(pair[1]) || kinds.has(kind)) continue
        kinds.add(kind)
        pairs.push(pair)
      }
      base.slotOverrides = pairs.flatMap(([a, b]) => [
        { ...a, templateId: template(own(b)) },
        { ...b, templateId: template(own(a)) },
      ])
      base.activeSwaps = base.slotOverrides
      // Moves to a rest day, in the workout's own week or another
      const used = new Set(
        before.slots.filter((s) => s.phase === 'GPP').map((s) => isoDate(before.dateOf(s)))
      )
      for (const slot of build.filter(() => pick(6) === 0)) {
        const to = new Date(before.weekStart(slot))
        to.setDate(to.getDate() + pick(7) + (pick(2) ? 7 * (pick(7) - 3) : 0))
        if (used.has(isoDate(to)) || isoDate(to) <= base.today) continue
        used.add(isoDate(to))
        base.dateOverrides = [...base.dateOverrides, { ...slot, dateISO: isoDate(to) }]
      }
      for (const answer of ['keep', 'plan'] as const) {
        const plan = { ...base, answers: [] as ChangeInput['answers'] }
        let { preview } = planTrainingDaysChange(plan)
        if (preview.waitsForCheckIn) continue
        const asked = new Set<number>()
        while (preview.conflicts.length > 0) {
          asked.add(preview.conflicts[0].week)
          plan.answers = [...plan.answers, { id: preview.conflicts[0].id, answer }]
          preview = planTrainingDaysChange(plan).preview
        }
        const first = preview.firstWeek.week
        const after = written(plan)
        const isLeft = (s: WorkoutSlot) => s.week >= first && s.day > days.length
        const holds = new Map(after.slotOverrides.map((o) => [slotKey(o), String(o.templateId)]))
        const at = (s: WorkoutSlot) => holds.get(slotKey(s)) ?? own(s)
        for (const [a, b] of pairs) {
          const whole = answer === 'keep' || !(isLeft(a) || isLeft(b))
          // The other side is in a week that stays: before the change, or answered
          const [soon, late] = a.week < b.week ? [a, b] : [b, a]
          const crosses =
            soon.week < first || (soon.week < late.week && asked.has(soon.week) && !isLeft(soon))
          if (!whole) undone++
          for (const [x, y] of [
            [a, b],
            [b, a],
          ])
            if (!isLeft(x) && at(x) !== (whole || crosses ? own(y) : own(x)))
              wrong.add(`${seed} ${answer}: ${slotKey(a)} and ${slotKey(b)}`)
        }
        const dates = new Map(after.dateOverrides.map((o) => [slotKey(o), o.dateISO]))
        const plannedOn = new Set(
          after.schedule.slots
            .filter((s) => s.phase === 'GPP' && s.week >= first)
            .map((s) => isoDate(after.schedule.dateOf(s)))
        )
        for (const move of base.dateOverrides) {
          const stays = answer === 'keep' || !plannedOn.has(move.dateISO)
          if (
            !isLeft(move) &&
            (stays || move.week < first) &&
            dates.get(slotKey(move)) !== move.dateISO
          )
            wrong.add(`${seed} ${answer}: the move of ${slotKey(move)}`)
        }
      }
    }
    expect([...wrong]).toEqual([])
    expect(undone).toBeGreaterThan(3 * SEEDS)
  })
})

describe('a swap in a phase still to come', () => {
  it('is never asked about: it stays with its slots, or goes with one', () => {
    const swap = (day: number, workout: number) => ({
      phase: 'SPP' as const,
      week: 1,
      day,
      templateId: template(`SPP-1-${workout}`),
    })
    const slotOverrides = [swap(1, 3), swap(3, 1)]
    const three = planTrainingDaysChange(input({ days: [2, 4, 6], slotOverrides }))
    expect(three.preview.conflicts).toEqual([])
    expect(three.write).toMatchObject({ overrides: { slotOverrides } })
    const two = planTrainingDaysChange(input({ days: [2, 4], slotOverrides }))
    expect(two.preview.conflicts).toEqual([])
    expect(two.write).toMatchObject({ overrides: { slotOverrides: [] } })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// THE PREVIEW AND THE SAVE
// ─────────────────────────────────────────────────────────────────────────────

type Options = Parameters<typeof setup>[1]

async function athlete(options?: Options) {
  const s = await setup(undefined, options)
  const args = (days: number[], on: number, answers?: ChangeInput['answers']) => ({
    days,
    ...dayOf(on),
    ...(answers ? { answers: [...answers] } : {}),
  })
  const preview = async (days: number[], on: number, answers?: ChangeInput['answers']) => {
    clock.now = Math.max(clock.now, at(on, 13))
    const result = await s.me.query(
      api.trainingDaysChange.previewTrainingDays,
      args(days, on, answers)
    )
    if (result.status !== 'ready') throw new Error(result.status)
    return result.preview
  }
  const saveWith = (
    days: number[],
    on: number,
    fingerprint: string,
    answers?: ChangeInput['answers']
  ) =>
    s.me.mutation(api.trainingDaysChange.saveTrainingDays, {
      ...args(days, on, answers),
      fingerprint,
    })
  /** Preview, answer every question the same way, and save. */
  const save = async (days: number[], on: number, answer: ConflictChoice = 'keep') => {
    let shown = await preview(days, on)
    const answers: { id: string; answer: ConflictChoice }[] = []
    while (shown.conflicts.length > 0) {
      answers.push({ id: shown.conflicts[0].id, answer })
      shown = await preview(days, on, answers)
    }
    const result = await saveWith(days, on, shown.fingerprint, answers)
    if (result.status !== 'saved') throw new Error(result.status)
    return result
  }
  const everything = () =>
    s.t.run(async (ctx) => ({
      programs: await ctx.db.query('user_programs').collect(),
      intakes: await ctx.db.query('intake_responses').collect(),
      sessions: await ctx.db.query('gpp_workout_sessions').collect(),
      overrides: await ctx.db.query('user_schedule_overrides').collect(),
      maxes: await ctx.db.query('user_maxes').collect(),
    }))
  const trainAll = async (list: readonly (readonly [string, number])[]) => {
    for (const [name, day] of list) await s.train(name, day)
  }
  const days = (on: number) => {
    clock.now = Math.max(clock.now, at(on, 13))
    return s.me.query(api.trainingDaysChange.getTrainingDays, dayOf(on))
  }
  return { ...s, preview, save, saveWith, everything, trainAll, days }
}

const FOUR = [1, 2, 4, 6]

describe('saving a change', () => {
  it('adds one entry and leaves the intake, sessions, maxes and past weeks alone', async () => {
    const s = await athlete()
    await s.trainAll(WEEKS_1_AND_2.slice(0, 4))
    await s.t.run(async (ctx) => {
      const exercise = (await ctx.db.query('exercises').first())!
      const { userId } = (await ctx.db.get(s.programId))!
      await ctx.db.insert('user_maxes', {
        userId,
        exerciseId: exercise._id,
        oneRepMax: 100,
        source: 'user_input',
        recordedAt: clock.now,
      })
    })
    const before = await s.everything()
    const lines = await s.lines(15)
    const preview = await s.preview(FOUR, 15)
    expect(await s.everything()).toEqual(before)

    const saved = await s.saveWith(FOUR, 15, preview.fingerprint)
    expect(saved).toMatchObject({
      status: 'saved',
      waitsForCheckIn: false,
      firstWeek: { phase: 'GPP', week: 3, startDate: iso(21), endDate: iso(27) },
      exceptions: [],
      trainingDays: {
        days: [1, 3, 5],
        waiting: [{ days: FOUR, phase: 'GPP', week: 3, startDate: iso(21) }],
      },
    })
    const after = await s.everything()
    const [program] = before.programs
    expect(after).toEqual({
      ...before,
      programs: [
        { ...program, trainingDaySets: [FOUR_FROM_WEEK_3], updatedAt: after.programs[0].updatedAt },
      ],
    })
    expect(program.weeksPerPhase).toBe(4)
    expect((await s.lines(15)).slice(0, 6)).toEqual(lines.slice(0, 6))
    expect((await s.today(16))?.name).toBe('W2D2')
  })

  it('gives Program the same week the sheet names, also when it starts on a rest day', async () => {
    // Weeks run Friday to Thursday, and the new days leave Friday out
    const s = await setup(undefined, { start: 10, days: [1, 5] })
    await s.train('W1D1', 11)
    const weekStarts = [11, 18, 25, 32, 39].map(iso)
    expect((await s.calendar(11)).weekStarts.slice(0, 5)).toEqual(weekStarts)
    const args = { days: [1, 3], ...dayOf(11) }
    const shown = await s.me.query(api.trainingDaysChange.previewTrainingDays, args)
    if (shown.status !== 'ready') throw new Error(shown.status)
    const { firstWeek, fingerprint } = shown.preview
    expect(firstWeek).toMatchObject({ week: 2, startDate: iso(18), endDate: iso(24) })
    await s.me.mutation(api.trainingDaysChange.saveTrainingDays, { ...args, fingerprint })
    const after = await s.calendar(11)
    expect(after.weekStarts).toHaveLength(12)
    expect(after.weekStarts.slice(0, 5)).toEqual(weekStarts)
    expect((await s.lines(11))[2]).toBe('21 W2D1')
  })

  it('three workouts, then four: the check-in comes after 14', async () => {
    const s = await athlete()
    await s.trainAll(WEEKS_1_AND_2.slice(0, 5))
    const { phaseTotal } = await s.preview(FOUR, 17)
    expect(phaseTotal).toEqual({ workouts: 14, endDate: iso(33) })
    await s.save(FOUR, 17)
    await s.trainAll([...WEEKS_1_AND_2.slice(5), ...WEEKS_3_AND_4.slice(0, -1)])
    expect(await s.status()).toMatchObject({ reassessmentPending: false })
    await s.trainAll(WEEKS_3_AND_4.slice(-1))
    expect((await s.status())?.completionStats).toMatchObject({ expected: 14, completed: 14 })
    expect(await s.summary(33)).toMatchObject({
      weeksCompleted: 4,
      weeksOnPlan: 4,
      fire: 'burning',
    })
  })

  it('shows what moved, was added and leaves, against the week as it is now', async () => {
    const s = await athlete()
    const more = await s.preview([1, 2, 6, 0], 8)
    expect(more.firstWeek).toMatchObject({ week: 2, startDate: iso(14) })
    expect(more.workouts).toMatchObject([
      { name: 'W2D1', date: iso(14), chosenDay: 1, change: 'unchanged', previousWeekday: null },
      { name: 'W2D2', date: iso(15), chosenDay: 2, change: 'moved', previousWeekday: 3 },
      { name: 'W2D3', date: iso(19), chosenDay: 6, change: 'moved', previousWeekday: 5 },
      { name: 'W2D4', date: iso(20), chosenDay: 0, change: 'added', previousWeekday: null },
    ])
    const fewer = await s.preview([5], 8)
    expect(fewer.workouts).toMatchObject([{ name: 'W2D1', change: 'moved', previousWeekday: 1 }])
    expect(fewer.leaving).toMatchObject([
      { name: 'W2D2', weekday: 3 },
      { name: 'W2D3', weekday: 5 },
    ])
    expect(fewer).toMatchObject({ days: [5], workoutsPerWeek: 1 })
  })

  it('saves days in any order, sorted', async () => {
    const s = await athlete()
    await s.save([6, 1, 4, 2], 8)
    expect((await s.program()).trainingDaySets).toEqual([set('GPP', 2, 14, FOUR)])
  })
})

describe('saving again', () => {
  it('a repeat of the same save adds nothing and says the same', async () => {
    const s = await athlete()
    const { fingerprint } = await s.preview(FOUR, 15)
    const first = await s.saveWith(FOUR, 15, fingerprint)
    const before = await s.everything()
    clock.now += 60_000
    expect(await s.saveWith(FOUR, 15, fingerprint)).toEqual(first)
    expect(await s.everything()).toEqual(before)
  })

  it('days already in force write nothing', async () => {
    const s = await athlete()
    const before = await s.everything()
    const preview = await s.preview([5, 3, 1], 15)
    expect(preview.unchanged).toBe(true)
    expect(await s.saveWith([5, 3, 1], 15, preview.fingerprint)).toMatchObject({ status: 'saved' })
    expect(await s.everything()).toEqual(before)
  })

  it('a second change to the same week wins, and the old days go back to their dates', async () => {
    const s = await athlete()
    const original = await s.lines(15)
    await s.save([2], 15)
    const second = await s.preview([4], 15)
    expect(second.workouts).toMatchObject([
      { name: 'W3D1', date: iso(24), change: 'moved', previousWeekday: 2 },
    ])
    expect(second.current.waiting).toMatchObject([{ days: [2] }])
    await s.save([4], 15)
    // A choice that never started leaves no trace, however often it changes
    expect((await s.program()).trainingDaySets).toEqual([set('GPP', 3, 21, [4])])
    await s.save([1, 3, 5], 15)
    expect((await s.program()).trainingDaySets).toEqual([set('GPP', 3, 21, [1, 3, 5])])
    expect(await s.lines(15)).toEqual(original)
    expect(await s.days(15)).toEqual({ days: [1, 3, 5], waiting: [] })
  })

  it('a change after one that started runs from the days in force', async () => {
    const s = await athlete()
    await s.save([2], 15)
    await s.trainAll([...WEEKS_1_AND_2, ['W3D1', 22]])
    const { firstWeek } = await s.preview([1, 5], 23)
    expect(firstWeek).toMatchObject({ week: 4, startDate: iso(28) })
    await s.save([1, 5], 23)
    expect((await s.lines(23)).slice(6)).toEqual(['22 W3D1 done', '28 W4D1', '32 W4D2'])
    expect(await s.days(23)).toMatchObject({ days: [2], waiting: [{ days: [1, 5], week: 4 }] })
    expect(await s.days(28)).toEqual({ days: [1, 5], waiting: [] })
    // The days that did start stay in the record
    expect((await s.program()).trainingDaySets).toEqual([
      set('GPP', 3, 21, [2]),
      set('GPP', 4, 28, [1, 5]),
    ])
  })

  it('a week trained ahead of its date keeps the days chosen for it', async () => {
    const s = await athlete()
    await s.trainAll(WEEKS_1_AND_2.slice(0, 3))
    await s.save([2, 4], 11)
    await s.train('W2D1', 12)
    await s.save([1, 3, 5], 12)
    expect((await s.program()).trainingDaySets).toEqual([
      set('GPP', 2, 14, [2, 4]),
      set('GPP', 3, 21, [1, 3, 5]),
    ])
  })

  it('a week that began under the last change keeps its days, before its first workout too', async () => {
    const s = await athlete()
    await s.trainAll(WEEKS_1_AND_2.slice(0, 3))
    await s.save([2, 4], 11)
    const { firstWeek, phaseTotal } = await s.preview([1, 3, 5], 14)
    expect(firstWeek).toMatchObject({ week: 3, startDate: iso(21) })
    expect(phaseTotal.workouts).toBe(11)
    await s.save([1, 3, 5], 14)
    expect((await s.lines(14)).slice(3, 8)).toEqual([
      '15 W2D1',
      '17 W2D2',
      '21 W3D1',
      '23 W3D2',
      '25 W3D3',
    ])
  })
})

describe('when the new days start', () => {
  it('ahead of the calendar: the first week nothing was done in', async () => {
    const s = await athlete()
    await s.trainAll([
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 10],
      ['W2D1', 11],
    ])
    expect((await s.preview(FOUR, 11)).firstWeek).toMatchObject({ week: 3, startDate: iso(21) })
  })

  it('ahead with a whole week done early: the next one, at its own date', async () => {
    const s = await athlete()
    await s.trainAll([
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 10],
    ])
    expect((await s.preview(FOUR, 10)).firstWeek).toMatchObject({ week: 2, startDate: iso(14) })
  })

  it('behind the calendar: a week that starts after today, and the open ones stay', async () => {
    const s = await athlete()
    await s.trainAll([['W1D1', 7]])
    const before = await s.lines(23)
    // Wednesday the 23rd is in week 3, which started on the 21st
    expect((await s.preview(FOUR, 23)).firstWeek).toMatchObject({ week: 4, startDate: iso(28) })
    await s.save(FOUR, 23)
    expect((await s.lines(23)).slice(0, 9)).toEqual(before.slice(0, 9))
    expect((await s.today(23))?.name).toBe('W1D2')
    expect(await s.cursor()).toBe('GPP 1.2')
  })

  it('a week that starts today keeps its days', async () => {
    const s = await athlete()
    expect((await s.preview(FOUR, 13)).firstWeek.week).toBe(2)
    expect((await s.preview(FOUR, 14)).firstWeek.week).toBe(3)
  })

  it('a workout moved up to today keeps its week as it is', async () => {
    const s = await athlete()
    // Week 2's first workout, from Monday the 14th to Sunday the 13th, by hand
    await s.t.run(async (ctx) => {
      const { userId } = (await ctx.db.get(s.programId))!
      await ctx.db.insert('user_schedule_overrides', {
        userId,
        userProgramId: s.programId,
        slotOverrides: [],
        dateOverrides: [{ phase: 'GPP', week: 2, day: 1, dateISO: iso(13) }],
        createdAt: clock.now,
        updatedAt: clock.now,
      })
    })
    expect((await s.preview(FOUR, 12)).firstWeek.week).toBe(2)
    expect((await s.preview(FOUR, 13)).firstWeek.week).toBe(3)
  })

  it('an open workout holds its week, and a paused one does too', async () => {
    const s = await athlete()
    await s.trainAll(WEEKS_1_AND_2.slice(0, 3))
    expect((await s.preview(FOUR, 11)).firstWeek.week).toBe(2)
    const { sessionId } = await s.start('W2D1', 12)
    expect((await s.preview(FOUR, 12)).firstWeek.week).toBe(3)
    await s.t.run((ctx) =>
      ctx.db.patch(sessionId, { pausedAt: clock.now, pauseReason: 'exit' as const })
    )
    expect((await s.preview(FOUR, 12)).firstWeek.week).toBe(3)
    // Discarded, the week is untouched again
    await s.t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' as const }))
    expect((await s.preview(FOUR, 12)).firstWeek.week).toBe(2)
  })

  it('a workout from a later week done early keeps that week, and the ones before it', async () => {
    const s = await athlete()
    await s.trainAll([['W1D1', 7]])
    // On a rest day nothing shifts: the workout fills its own slot in week 3
    await s.trainAll([['W3D1', 8]])
    expect((await s.preview([1, 4], 8)).firstWeek).toMatchObject({ week: 4, startDate: iso(28) })
  })

  it('an extra the week never planned holds only its own week', async () => {
    const s = await athlete()
    await s.trainAll([
      ['W1D1', 7],
      ['W2D6', 8],
    ])
    expect((await s.preview(FOUR, 8)).firstWeek.week).toBe(3)
    const later = await athlete()
    await later.trainAll([['W4D6', 8]])
    // The program counts the extra, so it is already part of the way through week 1
    expect((await later.preview(FOUR, 8)).firstWeek.week).toBe(2)
  })

  it('extras that carry the program into a week hold that week', async () => {
    const s = await athlete()
    await s.trainAll([...WEEKS_1_AND_2.slice(0, 3), ['W1D4', 12]])
    expect(await s.cursor()).toBe('GPP 2.2')
    expect((await s.preview([1], 12)).firstWeek.week).toBe(3)
  })

  it('a date far from now is not believed', async () => {
    const s = await athlete()
    clock.now = at(15)
    const result = await s.me.query(api.trainingDaysChange.previewTrainingDays, {
      days: FOUR,
      today: iso(1),
      timezoneOffsetMinutes: new Date(at(15)).getTimezoneOffset(),
    })
    expect(result).toMatchObject({ preview: { firstWeek: { week: 3 } } })
  })

  it('a plan that began midweek runs from the weekday its weeks start on', async () => {
    const s = await athlete({ start: 10 })
    const { firstWeek, workouts } = await s.preview([4, 5], 16)
    expect(firstWeek).toMatchObject({ week: 2, startDate: iso(18), endDate: iso(24) })
    expect(workouts).toMatchObject([
      { name: 'W2D1', chosenDay: 5, date: iso(18), change: 'unchanged' },
      { name: 'W2D2', chosenDay: 4, date: iso(24), change: 'moved', previousWeekday: 1 },
    ])
  })
})

describe('in a phase’s last week', () => {
  /** Every workout of the phase but the last. */
  const nearlyDone = async () => {
    const s = await athlete()
    await s.trainAll([
      ...WEEKS_1_AND_2,
      ['W3D1', 21],
      ['W3D2', 23],
      ['W3D3', 25],
      ['W4D1', 28],
      ['W4D2', 30],
    ])
    return s
  }

  it('the days wait for the check-in, and this phase stays as it is', async () => {
    const s = await nearlyDone()
    const before = await s.lines(30)
    const preview = await s.preview(FOUR, 30)
    expect(preview).toMatchObject({
      waitsForCheckIn: true,
      firstWeek: { phase: 'SPP', week: 1, startDate: null, endDate: null },
      workoutsPerWeek: 4,
      phaseTotal: { workouts: 16, endDate: null },
      conflicts: [],
    })
    expect(preview.workouts.map((w) => [w.name, w.weekday, w.change])).toEqual([
      ['SPP W1D1', 1, 'unchanged'],
      ['SPP W1D2', 2, 'moved'],
      ['SPP W1D3', 4, 'moved'],
      ['SPP W1D4', 6, 'added'],
    ])
    expect((await s.save(FOUR, 30)).trainingDays).toEqual({
      days: [1, 3, 5],
      waiting: [{ days: FOUR, phase: null, week: null, startDate: null }],
    })
    expect(await s.program()).toMatchObject({ nextPhaseDays: FOUR })
    expect(await s.program()).not.toHaveProperty('trainingDaySets')
    expect(await s.lines(30)).toEqual(before)
    await s.train('W4D3', 32)
    expect((await s.status())?.completionStats).toMatchObject({ expected: 12, completed: 12 })
  })

  it.each([
    ['on time', 34, 'move_on', 'SPP', ['35 SPP W1D1', '36 SPP W1D2', '38 SPP W1D3', '40 SPP W1D4']],
    ['late', 44, 'move_on', 'SPP', ['45 SPP W1D1', '47 SPP W1D2', '49 SPP W1D3', '50 SPP W1D4']],
    ['a repeat', 34, 'repeat', 'GPP', ['35 W1D1', '36 W1D2', '38 W1D3', '40 W1D4']],
  ] as const)('check-in %s', async (_, day, decision, phase, week1) => {
    const s = await nearlyDone()
    await s.save(FOUR, 30)
    await s.train('W4D3', 32)
    await s.checkIn(day, decision)
    const open = (await s.lines(day, phase)).filter((line) => !line.endsWith('done'))
    expect(open.slice(0, 4)).toEqual([...week1])
    expect(open).toHaveLength(16)
    expect(await s.program()).not.toHaveProperty('nextPhaseDays')
    expect(await s.days(day + 1)).toEqual({ days: FOUR, waiting: [] })
  })

  it('a check-in that is already due comes first, even ahead of the calendar', async () => {
    const s = await athlete()
    await s.endPhase('GPP')
    expect(await s.preview(FOUR, 8)).toMatchObject({ waitsForCheckIn: true })
  })

  it('after the last phase they start the new cycle', async () => {
    const s = await athlete()
    await s.endPhase('SSP')
    expect((await s.preview([2], 88)).firstWeek).toMatchObject({ phase: 'GPP', week: 1 })
    await s.save([2], 88)
    await s.checkIn(95)
    expect((await s.calendar(96)).totalWorkouts).toBe(12)
  })

  it('choosing the old days again takes the choice back', async () => {
    const s = await nearlyDone()
    await s.save(FOUR, 30)
    const before = await s.everything()
    await s.save(FOUR, 30)
    expect(await s.everything()).toEqual(before)
    await s.save([1, 3, 5], 30)
    expect(await s.program()).not.toHaveProperty('nextPhaseDays')
  })

  it('a choice that can start in this phase replaces one that waited', async () => {
    const s = await athlete()
    await s.trainAll([...WEEKS_1_AND_2, ['W3D1', 21], ['W3D2', 23], ['W3D3', 25]])
    const { sessionId } = await s.start('W4D1', 26)
    await s.save([2], 26)
    expect(await s.program()).toMatchObject({ nextPhaseDays: [2] })
    // Week 4 opens up again when that workout is discarded
    await s.t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' as const }))
    await s.save([1, 4], 26)
    const program = await s.program()
    expect(program.trainingDaySets).toEqual([set('GPP', 4, 28, [1, 4])])
    expect(program).not.toHaveProperty('nextPhaseDays')
    expect((await s.lines(26, 'SPP')).slice(0, 2)).toEqual(['35 SPP W1D1', '38 SPP W1D2'])
  })

  it('keeping this phase’s days also drops a choice that waited', async () => {
    const s = await athlete()
    await s.change({ nextPhaseDays: [2] })
    await s.save([1, 3, 5], 8)
    expect(await s.program()).not.toHaveProperty('nextPhaseDays')
    expect(await s.program()).not.toHaveProperty('trainingDaySets')
  })
})

describe('moved and swapped workouts', () => {
  const overrides = async (s: Awaited<ReturnType<typeof athlete>>) =>
    (await s.everything()).overrides[0]

  it('stay while their slot is there and the date is free', async () => {
    const s = await athlete()
    await s.move(1, 3, 12, 8)
    await s.move(2, 1, 17, 8)
    const before = await overrides(s)
    const preview = await s.preview([1, 3, 6], 8)
    expect(preview.conflicts).toEqual([])
    // In date order: the second workout now comes before the first
    expect(preview.workouts[1]).toMatchObject({
      name: 'W2D1',
      chosenDay: 1,
      date: iso(17),
      change: 'unchanged',
    })
    expect(preview.exceptions).toMatchObject([
      { name: 'W2D1', week: 2, date: iso(17), moved: true, swapped: false },
    ])
    expect((await s.save([1, 3, 6], 8)).exceptions).toHaveLength(1)
    expect(await overrides(s)).toEqual(before)
    expect((await s.lines(8)).slice(2, 6)).toEqual(['12 W1D3', '16 W2D2', '17 W2D1', '19 W2D3'])
  })

  it('a swap shows its workout, and stays', async () => {
    const s = await athlete()
    await s.swap({ W2D1: 'W2D2', W2D2: 'W2D1' })
    const preview = await s.preview([1, 4], 8)
    expect(preview.conflicts).toEqual([])
    expect(preview.workouts).toMatchObject([
      { name: 'W2D2', date: iso(14), change: 'unchanged' },
      { name: 'W2D1', date: iso(17), change: 'moved', previousWeekday: 3 },
    ])
    expect(preview.leaving).toMatchObject([{ name: 'W2D3' }])
  })

  describe('a moved workout whose slot leaves', () => {
    const moved = async () => {
      const s = await athlete()
      await s.move(2, 3, 19, 8)
      return s
    }

    it('is asked about once, and nothing is saved until it is answered', async () => {
      const s = await moved()
      const before = await s.everything()
      const preview = await s.preview([1, 4], 8)
      expect(preview.conflicts).toMatchObject([
        {
          phase: 'GPP',
          week: 2,
          workouts: [
            { name: 'W2D3', movedTo: iso(19), swapped: false, reason: 'no_slot', takenBy: null },
          ],
          answers: [
            {
              answer: 'keep',
              week: [
                { name: 'W2D1', date: iso(14) },
                { name: 'W2D3', date: iso(19) },
              ],
            },
            {
              answer: 'plan',
              week: [
                { name: 'W2D1', date: iso(14) },
                { name: 'W2D2', date: iso(17) },
              ],
            },
          ],
        },
      ])
      expect(await s.saveWith([1, 4], 8, preview.fingerprint)).toEqual({
        status: 'unanswered',
        preview,
      })
      // Nor by an answer to another question
      const other = [{ id: 'GPP-2-old', answer: 'keep' as const }]
      expect(await s.saveWith([1, 4], 8, preview.fingerprint, other)).toMatchObject({
        status: 'unanswered',
      })
      expect(await s.everything()).toEqual(before)
    })

    it('keep: it takes the last other workout’s place', async () => {
      const s = await moved()
      await s.save([1, 4], 8, 'keep')
      expect((await s.lines(8)).slice(3, 6)).toEqual(['14 W2D1', '19 W2D3', '21 W3D1'])
      clock.now = at(19)
      expect((await s.today(19))?.name).toBe('W2D3')
    })

    it('plan: the week follows the new days', async () => {
      const s = await moved()
      await s.save([1, 4], 8, 'plan')
      expect((await s.lines(8)).slice(3, 6)).toEqual(['14 W2D1', '17 W2D2', '21 W3D1'])
      expect(await overrides(s)).toMatchObject({ dateOverrides: [], slotOverrides: [] })
    })
  })

  describe('a moved workout whose date the new days take', () => {
    const moved = async () => {
      const s = await athlete()
      await s.move(2, 1, 15, 8)
      return s
    }

    it('keep: the two trade places', async () => {
      const s = await moved()
      const [conflict] = (await s.preview([1, 2, 5], 8)).conflicts
      expect(conflict.workouts).toMatchObject([
        { name: 'W2D1', movedTo: iso(15), reason: 'date_taken', takenBy: 'W2D2' },
      ])
      await s.save([1, 2, 5], 8, 'keep')
      expect((await s.lines(8)).slice(3, 6)).toEqual(['14 W2D2', '15 W2D1', '18 W2D3'])
    })

    it('plan: it goes back to its place in the week', async () => {
      const s = await moved()
      await s.save([1, 2, 5], 8, 'plan')
      expect((await s.lines(8)).slice(3, 6)).toEqual(['14 W2D1', '15 W2D2', '18 W2D3'])
    })
  })

  describe('a swap that loses one of its slots', () => {
    const swapped = async () => {
      const s = await athlete()
      await s.swap({ W2D1: 'W2D3', W2D3: 'W2D1' })
      return s
    }

    it('keep: both workouts stay', async () => {
      const s = await swapped()
      const [conflict] = (await s.preview([1, 4], 8)).conflicts
      expect(conflict.workouts).toMatchObject([
        { name: 'W2D1', movedTo: null, swapped: true, reason: 'no_slot' },
      ])
      await s.save([1, 4], 8, 'keep')
      expect((await s.lines(8)).slice(3, 5)).toEqual(['14 W2D3', '17 W2D1'])
    })

    it('plan: the whole swap is undone', async () => {
      const s = await swapped()
      await s.save([1, 4], 8, 'plan')
      expect((await s.lines(8)).slice(3, 5)).toEqual(['14 W2D1', '17 W2D2'])
    })
  })

  it('asks once a week, soonest first, and an answer leaves the rest', async () => {
    const s = await athlete()
    await s.move(3, 3, 26, 8)
    await s.move(2, 3, 19, 8)
    await s.move(2, 2, 17, 8)
    const { conflicts } = await s.preview([1], 8)
    expect(conflicts.map((c) => [c.week, c.workouts.length])).toEqual([
      [2, 2],
      [3, 1],
    ])
    const answered = await s.preview([1], 8, [{ id: conflicts[0].id, answer: 'plan' }])
    expect(answered.conflicts).toEqual([conflicts[1]])
    expect(answered.workouts).toMatchObject([{ name: 'W2D1', date: iso(14) }])
    // The same question under other days is another question
    const other = await s.preview([2], 8, [{ id: conflicts[0].id, answer: 'plan' }])
    expect(other.conflicts).toHaveLength(2)
  })

  it('a later `plan` leaves a week answered `keep` alone', async () => {
    const s = await athlete()
    await s.swap({ W2D3: 'W3D3', W3D3: 'W2D3' })
    const answers: { id: string; answer: ConflictChoice }[] = []
    for (const answer of ['keep', 'plan'] as const) {
      const [{ id }] = (await s.preview([1, 4], 8, answers)).conflicts
      answers.push({ id, answer })
    }
    const { conflicts, fingerprint } = await s.preview([1, 4], 8, answers)
    expect(conflicts).toEqual([])
    await s.saveWith([1, 4], 8, fingerprint, answers)
    expect((await s.lines(8)).slice(3, 7)).toEqual(['14 W2D1', '17 W3D3', '21 W3D1', '24 W3D2'])
  })

  it('says which workouts of other weeks an answer changes', async () => {
    const s = await athlete()
    await s.swap({ W2D1: 'W3D3', W3D3: 'W2D1' })
    const [conflict] = (await s.preview([1, 4], 8)).conflicts
    expect(conflict.week).toBe(3)
    expect(conflict.answers).toMatchObject([
      { answer: 'keep', otherWeeks: [{ week: 2, day: 1, name: 'W3D3', date: iso(14) }] },
      { answer: 'plan', otherWeeks: [{ week: 2, day: 1, name: 'W2D1', date: iso(14) }] },
    ])
    await s.save([1, 4], 8, 'plan')
    expect((await s.lines(8)).slice(3, 7)).toEqual(['14 W2D1', '17 W2D2', '21 W3D1', '24 W3D2'])
  })

  it('never brings back a swap from a week that lost it', async () => {
    const s = await athlete()
    await s.swap({ W2D1: 'W2D3', W2D3: 'W2D1' })
    await s.save([1, 4], 8, 'plan')
    await s.save([1, 3, 5], 8)
    expect((await s.lines(8)).slice(3, 6)).toEqual(['14 W2D1', '16 W2D2', '18 W2D3'])
  })
})

describe('when something changed between the preview and the save', () => {
  it('a workout started in the first new week: nothing is written', async () => {
    const s = await athlete()
    await s.trainAll(WEEKS_1_AND_2.slice(0, 3))
    const { fingerprint } = await s.preview(FOUR, 11)
    await s.start('W2D1', 12)
    const before = await s.everything()
    const result = await s.saveWith(FOUR, 12, fingerprint)
    expect(result).toMatchObject({ status: 'stale', preview: { firstWeek: { week: 3 } } })
    expect(await s.everything()).toEqual(before)
    // And the new preview can be saved
    if (result.status !== 'stale') throw new Error(result.status)
    expect(await s.saveWith(FOUR, 12, result.preview.fingerprint)).toMatchObject({
      status: 'saved',
    })
  })

  it('a workout started in the current week changes nothing about it', async () => {
    const s = await athlete()
    const { fingerprint } = await s.preview(FOUR, 7)
    await s.start('W1D1', 7)
    expect(await s.saveWith(FOUR, 7, fingerprint)).toMatchObject({ status: 'saved' })
  })

  it('a workout moved, other days saved, or the week begun: nothing is written', async () => {
    const s = await athlete()
    const { fingerprint } = await s.preview([1, 3], 8)
    await s.move(2, 1, 17, 8)
    expect(await s.saveWith([1, 3], 8, fingerprint)).toMatchObject({ status: 'stale' })
    const second = await s.preview([1, 3], 8)
    await s.save([2], 8)
    expect(await s.saveWith([1, 3], 8, second.fingerprint)).toMatchObject({ status: 'stale' })
    const third = await s.preview([1, 3], 8)
    clock.now = at(22)
    expect(await s.saveWith([1, 3], 22, third.fingerprint)).toMatchObject({ status: 'stale' })
    // Another choice than the one previewed
    const fourth = await s.preview([1, 3], 22)
    expect(await s.saveWith([1, 4], 22, fourth.fingerprint)).toMatchObject({ status: 'stale' })
    expect((await s.program()).trainingDaySets).toEqual([set('GPP', 2, 14, [2])])
  })
})

describe('what can’t be saved', () => {
  it.each([[[]], [[1, 1]], [[7]], [[-1]], [[1.5]], [[0, 1, 2, 3, 4, 5, 6, 0]], [[Number.NaN]]])(
    'days %j',
    async (days) => {
      const s = await athlete()
      const before = await s.everything()
      const invalid = { status: 'invalid_days' }
      expect(
        await s.me.query(api.trainingDaysChange.previewTrainingDays, { days, ...dayOf(8) })
      ).toEqual(invalid)
      expect(await s.saveWith(days, 8, 'any')).toEqual(invalid)
      expect(await s.everything()).toEqual(before)
    }
  )

  it('another athlete’s program, or any while signed out', async () => {
    const s = await athlete()
    const { fingerprint } = await s.preview(FOUR, 8)
    const before = await s.everything()
    await s.t.run((ctx) =>
      ctx.db.insert('users', {
        email: 'other@example.com',
        name: 'Other',
        clerkId: 'clerk_other',
        role: 'client',
        createdAt: clock.now,
        intakeCompletedAt: clock.now,
      })
    )
    const args = { days: FOUR, ...dayOf(8) }
    const { getTrainingDays, previewTrainingDays, saveTrainingDays } = api.trainingDaysChange
    const other = s.t.withIdentity({ subject: 'clerk_other' })
    const noProgram = { status: 'unavailable', reason: 'no_program' }
    expect(await other.query(previewTrainingDays, args)).toEqual(noProgram)
    expect(await other.mutation(saveTrainingDays, { ...args, fingerprint })).toEqual(noProgram)
    expect(await other.query(getTrainingDays, dayOf(8))).toBeNull()

    expect(await s.t.query(previewTrainingDays, args)).toEqual({
      status: 'unavailable',
      reason: 'signed_out',
    })
    await expect(s.t.mutation(saveTrainingDays, { ...args, fingerprint })).rejects.toThrow(
      'Not authenticated'
    )
    expect(await s.t.query(getTrainingDays, dayOf(8))).toBeNull()
    expect(await s.everything()).toEqual(before)
  })

  it('a paused program', async () => {
    const s = await athlete()
    await s.t.run((ctx) => ctx.db.patch(s.programId, { pausedAt: clock.now }))
    expect(await s.saveWith(FOUR, 8, 'any')).toEqual({
      status: 'unavailable',
      reason: 'program_paused',
    })
  })
})

describe('whole swaps, one workout a date, and possible days', () => {
  it.each([4, 5, 8])(
    'a dropped day that comes back, in %i weeks, holds each workout once',
    async (weeksPerPhase) => {
      const s = await athlete({ weeksPerPhase })
      await s.move(2, 3, 19, 8)
      await s.save([1, 4], 8, 'keep')
      await s.save([1, 3, 5], 8, 'keep')
      const week2 = (await s.shown(8)).filter((w) => w.phase === 'GPP' && w.week === 2)
      expect(week2.map((w) => w.name).sort()).toEqual(['W2D1', 'W2D2', 'W2D3'])
    }
  )

  it('half a swap left from elsewhere does not come back with its slot', async () => {
    const s = await athlete({ days: [1, 4] })
    await s.swap({ W2D3: 'W2D1' })
    await s.save([1, 3, 5], 8)
    expect((await s.lines(8)).slice(2, 5)).toEqual(['14 W2D1', '16 W2D2', '18 W2D3'])
  })

  it('a later workout started early keeps the unseen side of a swap', async () => {
    const s = await athlete()
    await s.swap({ W2D1: 'W2D3', W2D3: 'W2D1' })
    await s.save([1, 4], 8, 'keep')
    // Shifts every workout from Wednesday the 9th to the first of week 3
    await s.train('W3D1', 9)
    await s.save([1, 3, 5], 9)
    const names = (await s.shown(9)).filter((w) => w.phase === 'GPP').map((w) => w.name)
    expect(names).toHaveLength(12)
    expect(new Set(names).size).toBe(12)
  })

  it.each([
    [
      5,
      { W2D1: 'W4D2', W5D2: 'W2D1', W3D1: 'W3D3', W4D3: 'W2D1' },
      4,
      { W2D1: 'W4D2', W5D2: 'W2D1' },
    ],
    [
      8,
      { W2D1: 'W4D2', W8D2: 'W1D1', W3D1: 'W3D3', W5D3: 'W2D1' },
      5,
      { W2D1: 'W4D2', W8D2: 'W1D1' },
    ],
  ] as const)(
    'in %i weeks, plan undoes only the swap that lost its slot',
    async (weeksPerPhase, swaps, week, left) => {
      const s = await athlete({ weeksPerPhase })
      await s.swap(swaps)
      const { conflicts } = await s.preview([1, 4], 8)
      expect(conflicts.map((c) => c.week)).toEqual([week])
      await s.save([1, 4], 8, 'plan')
      const { slotOverrides } = (await s.everything()).overrides[0]
      expect(
        Object.fromEntries(slotOverrides.map((o) => [`W${o.week}D${o.day}`, o.templateId]))
      ).toEqual(
        Object.fromEntries(Object.entries(left).map(([slot, name]) => [slot, s.templates[name]]))
      )
    }
  )

  it('plan leaves a swap with an earlier week whole', async () => {
    const s = await athlete()
    await s.swap({ W1D3: 'W4D3', W4D3: 'W1D3' })
    const before = (await s.everything()).overrides[0].slotOverrides
    await s.save([1, 4], 8, 'plan')
    expect((await s.everything()).overrides[0].slotOverrides).toEqual(before)
    expect((await s.lines(8)).slice(0, 3)).toEqual(['7 W1D1', '9 W1D2', '11 W4D3'])
  })

  it.each(['keep', 'plan'] as const)(
    'a workout moved out of this week keeps its date alone (%s)',
    async (answer) => {
      const s = await athlete({ start: 10 })
      await s.move(1, 3, 19, 11)
      expect((await s.preview([1, 6], 11)).conflicts).toEqual([])
      await s.save([1, 6], 11, answer)
      expect((await s.lines(11)).slice(2, 5)).toEqual(['19 W1D3', '20 W2D1', '21 W2D2'])
    }
  )

  it('with no free date in the first new week, the change starts a week later', async () => {
    const s = await athlete({ start: 10 })
    await s.move(1, 3, 19, 11)
    expect((await s.preview([0, 1, 2, 3, 4, 5], 11)).firstWeek.week).toBe(2)
    expect((await s.preview([0, 1, 2, 3, 4, 5, 6], 11)).firstWeek.week).toBe(3)
    await s.save([0, 1, 2, 3, 4, 5, 6], 11)
    const dates = (await s.shown(11)).filter((w) => w.phase === 'GPP').map((w) => w.on)
    expect(new Set(dates).size).toBe(dates.length)
  })

  it('an extra finished after the preview stays history, and its new slot stays open', async () => {
    const s = await athlete()
    const { fingerprint } = await s.preview(FOUR, 8)
    await s.train('W4D4', 8)
    expect(await s.saveWith(FOUR, 8, fingerprint)).toMatchObject({ status: 'saved' })
    expect((await s.lines(8)).filter((line) => line.includes('W4D4'))).toEqual([
      '8 W4D4 done',
      '33 W4D4',
    ])
  })

  it.each([
    ['yesterday’s date', { today: '2030-01-13', timezoneOffsetMinutes: 0 }],
    ['an offset no place has', { timezoneOffsetMinutes: 1300 }],
    ['both', { today: '2030-01-13', timezoneOffsetMinutes: 1300 }],
    ['yesterday’s date and no offset', { today: '2030-01-13' }],
    ['a date that does not exist', { today: '2030-01-00', timezoneOffsetMinutes: 0 }],
  ])('%s does not reach the week under way', async (_, day) => {
    const s = await athlete()
    clock.now = Date.UTC(2030, 0, 14, 18)
    expect(
      await s.me.query(api.trainingDaysChange.previewTrainingDays, { days: FOUR, ...day })
    ).toMatchObject({ preview: { firstWeek: { week: 3 } } })
  })

  it('a save just after midnight is not judged by the day before', async () => {
    const s = await athlete()
    // Sunday the 13th, 11:59 pm in California, and two minutes later
    clock.now = Date.UTC(2030, 0, 14, 7, 59)
    const args = { days: [2, 4], today: '2030-01-13', timezoneOffsetMinutes: 480 }
    const shown = await s.me.query(api.trainingDaysChange.previewTrainingDays, args)
    if (shown.status !== 'ready') throw new Error(shown.status)
    expect(shown.preview.firstWeek).toMatchObject({ week: 2, startDate: iso(14) })
    clock.now += 2 * 60_000
    const before = await s.everything()
    const { fingerprint } = shown.preview
    expect(
      await s.me.mutation(api.trainingDaysChange.saveTrainingDays, { ...args, fingerprint })
    ).toMatchObject({
      status: 'stale',
      preview: { firstWeek: { week: 3, startDate: iso(21) } },
    })
    expect(await s.everything()).toEqual(before)
  })

  it('leaves the date of a workout of the last phase that was moved into this one', async () => {
    const s = await athlete({ weeksPerPhase: 2, start: 10, days: [1, 5] })
    await s.trainAll([
      ['W1D1', 11],
      ['W1D2', 14],
      ['W4D1', 18],
      ['W4D3', 19],
    ])
    await s.checkIn(19)
    const { fingerprint } = await s.preview([5, 6], 19)
    await s.move(2, 2, 26, 19)
    expect(await s.saveWith([5, 6], 19, fingerprint)).toMatchObject({ status: 'stale' })
    await s.save([5, 6], 19)
    const open = (await s.shown(19)).filter((w) => !w.isCompleted).map((w) => w.on)
    expect(open).toContain(26)
    expect(new Set(open).size).toBe(open.length)
  })

  it.each([
    ['chosen at the check-in and again after it', [1, 3, 5]],
    ['chosen only after it', undefined],
  ])('days %s keep the streak of that week', async (_, atCheckIn) => {
    const s = await athlete({ days: [1] })
    await s.trainAll([
      ['W1D1', 13],
      ['W2D1', 20],
      ['W3D1', 27],
      ['W4D1', 34],
    ])
    if (atCheckIn) await s.save(atCheckIn, 34)
    await s.checkIn(34)
    expect(await s.summary(34)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
    await s.save([1, 2, 3, 5], 34)
    expect(await s.summary(34)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
    expect(await s.summary(41)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
  })

  it('a workout done the day after a check-in does not lower that week', async () => {
    const s = await athlete({ days: [1] })
    await s.trainAll([
      ['W1D1', 7],
      ['W2D1', 14],
      ['W3D1', 21],
    ])
    await s.save([1, 3, 5], 28)
    await s.train('W4D1', 28)
    await s.checkIn(35)
    await s.save([1], 35)
    await s.train('SPP W2D1', 36)
    // One of the three it began with: short
    expect(await s.summary(42)).toMatchObject({ weeksOnPlan: 4, fire: 'low' })
  })

  it('two answers to one question count as none', async () => {
    const s = await athlete()
    await s.move(2, 3, 19, 8)
    const { conflicts, fingerprint } = await s.preview([1, 4], 8)
    const both = (['keep', 'plan'] as const).map((answer) => ({ id: conflicts[0].id, answer }))
    expect(await s.saveWith([1, 4], 8, fingerprint, both)).toMatchObject({ status: 'unanswered' })
    const twice = [both[1], both[1]]
    expect(await s.saveWith([1, 4], 8, fingerprint, twice)).toMatchObject({ status: 'saved' })
  })

  it('takes no more answers than there can be questions', async () => {
    const s = await athlete()
    const { fingerprint } = await s.preview(FOUR, 8)
    const many = Array.from({ length: 51 }, (_, i) => ({ id: `${i}`, answer: 'keep' as const }))
    const args = { days: FOUR, answers: many, ...dayOf(8) }
    const refused = { status: 'invalid_answers' }
    expect(await s.me.query(api.trainingDaysChange.previewTrainingDays, args)).toEqual(refused)
    expect(await s.saveWith(FOUR, 8, fingerprint, many)).toEqual(refused)
    expect(await s.saveWith(FOUR, 8, fingerprint, many.slice(1))).toMatchObject({ status: 'saved' })
  })

  it('a preview of another program is not this one’s', () => {
    const plan = input({ days: FOUR })
    const _id = 'another' as Id<'user_programs'>
    const other = { ...plan, program: { ...plan.program, _id } }
    const print = (of: ChangeInput) => planTrainingDaysChange(of).preview.fingerprint
    expect(print(other)).not.toBe(print(plan))
  })

  it('lists the first week in date order, with the day each workout belongs to', async () => {
    const s = await athlete()
    await s.move(2, 1, 17, 8)
    const { workouts } = await s.preview([1, 3, 6], 8)
    expect(workouts.map((w) => [w.name, w.date, w.chosenDay])).toEqual([
      ['W2D2', iso(16), 3],
      ['W2D1', iso(17), 1],
      ['W2D3', iso(19), 6],
    ])
  })
})

describe('changing days again and again', () => {
  const FROM = 1
  const RUNS = SEEDS

  /**
   * One athlete, driven at random through the app's own functions: workouts,
   * extras, moves, swaps and two to four changes of days, checked after each.
   */
  async function run(seed: number, weeksPerPhase: number) {
    const pick = random(seed)
    const start = pick(2) ? 7 : 10
    const original = ALL_CHOICES[pick(127)]
    const s = await athlete({ weeksPerPhase, start, days: original })
    const wrong: string[] = []
    let on = start
    const build = async () => (await s.shown(on)).filter((w) => w.phase === 'GPP')
    const open = async () => (await build()).filter((w) => !w.isCompleted)
    const overrides = async () => (await s.everything()).overrides[0]
    const own = (slot: SlotRef) =>
      `W${mapUserWeekToTemplateWeek(slot.week, weeksPerPhase)}D${slot.day}`
    const names = new Map(Object.entries(s.templates).map(([name, id]) => [String(id), name]))
    const shared = (list: { on: number }[]) => new Set(list.map((w) => w.on)).size < list.length
    /** Start as the app does, naming the slot, or as an installed build that names none. */
    const train = async ({ name, phase, week, day }: WorkoutSlot & { name: string }) => {
      if (pick(3) === 0) return s.train(name, on)
      clock.now = at(on)
      const { sessionId } = await s.me.mutation(api.gppWorkoutSessions.startSession, {
        templateId: s.templates[name],
        slot: { phase, week, day },
        ...dayOf(on),
      })
      return s.finish(sessionId)
    }
    /** Refused moves, swaps and starts are the app's own rules at work. */
    const attempt = async (act: () => Promise<unknown>) => {
      try {
        await act()
      } catch (error) {
        const text = String(error)
        if (!/cannot|can only|within the same|finish or end/i.test(text)) throw error
      }
    }
    const swap = (a: WorkoutSlot, b: WorkoutSlot) =>
      attempt(() =>
        s.t.run(async (ctx) => {
          const program = (await ctx.db.get(s.programId))!
          await applyWorkoutSwap(ctx, (await ctx.db.get(program.userId))!, program, a, b)
        })
      )

    for (let saves = 2 + pick(3); saves > 0; saves--) {
      for (let acts = 2 + pick(5); acts > 0; acts--) {
        const list = await open()
        if (list.length < 2 || (await s.status())?.reassessmentPending) break
        const some = () => list[pick(list.length)]
        const kind = pick(8)
        if (kind < 3) {
          const next = list.find((w) => w.on >= on) ?? list[0]
          on = Math.max(on, next.on)
          await train(next)
        } else if (kind === 3) {
          // Any workout of the catalog: early, or an extra
          await s.train(`W${1 + pick(4)}D${1 + pick(7)}`, on)
        } else if (kind < 6) {
          const { week, day, on: from } = some()
          const sunday = from - weekday(from)
          await attempt(() => s.move(week, day, sunday + pick(7), on))
        } else await swap(some(), some())
      }
      clock.now = Math.max(clock.now, at(on, 13))
      const [before, raw] = [await build(), await overrides()]
      const recorded = (await s.program()).trainingDaySets ?? []
      if (shared(before.filter((w) => !w.isCompleted))) return { wrong, saved: 0 }
      const days = pick(3) === 0 ? original : ALL_CHOICES[pick(127)]
      let shown = await s.preview(days, on)
      const answers: { id: string; answer: ConflictChoice }[] = []
      while (shown.conflicts.length > 0) {
        answers.push({ id: shown.conflicts[0].id, answer: pick(2) ? 'keep' : 'plan' })
        shown = await s.preview(days, on, answers)
      }
      const result = await s.saveWith(days, on, shown.fingerprint, answers)
      const check = (what: string, ok: boolean) => {
        if (!ok) wrong.push(`seed ${seed}, ${weeksPerPhase} weeks, save ${saves}: ${what}`)
      }
      check('saved', result.status === 'saved')
      const [after, rawAfter] = [await build(), await overrides()]
      const first = shown.waitsForCheckIn ? Infinity : shown.firstWeek.week
      const earlier = <T extends { week: number; phase: string }>(list: readonly T[] = []) =>
        JSON.stringify(list.filter((w) => w.phase === 'GPP' && w.week < first))
      const slots = (list: typeof after) => list.filter((w) => !w.loggedOnly)
      check('weeks before', earlier(slots(after)) === earlier(slots(before)))
      check('saved moves before', earlier(rawAfter?.dateOverrides) === earlier(raw?.dateOverrides))
      check('saved swaps before', earlier(rawAfter?.slotOverrides) === earlier(raw?.slotOverrides))
      check('a shared date', !shared(after.filter((w) => !w.isCompleted)))
      // Whole weeks. What they hold, with the unseen side of each trade, is
      // exactly what those slots began with
      const inPlan = new Set(slots(after).map(slotKey))
      const unseen = (rawAfter?.slotOverrides ?? []).filter(
        (o) => o.phase === 'GPP' && !inPlan.has(slotKey(o))
      )
      check(
        'each workout as often as planned',
        [...slots(after).map((w) => w.name), ...unseen.map((o) => names.get(o.templateId)!)]
          .sort()
          .join() === [...slots(after), ...unseen].map(own).sort().join()
      )
      const record = (await s.program()).trainingDaySets ?? []
      check(
        'the record is in order',
        record.every((e, i) => i === 0 || record[i - 1].startDate < e.startDate)
      )
      if (!shown.waitsForCheckIn) {
        // Under days that changed before, a week runs from its recorded date
        const set = recorded.findLast((e) => e.week <= first)
        const planned = set && new Date(`${set.startDate}T12:00`)
        planned?.setDate(planned.getDate() + (first - set!.week) * 7)
        const { startDate } = shown.firstWeek
        check('starts after today', !!startDate && startDate > iso(on))
        check('keeps the start of its week', !planned || startDate === isoDate(planned))
        const week = (n: number) => slots(after).filter((w) => w.week === n)
        for (let n = first; n <= weeksPerPhase; n++)
          check(`week ${n} is whole`, week(n).length === days.length)
        const line = (w: { name: string; date?: string | null; on?: number }) =>
          `${w.date ?? iso(w.on!)} ${w.name}`
        check(
          'the preview',
          shown.workouts.map(line).join() === week(first).map(line).sort().join()
        )
        const placed = new Set(slots(after).map((w) => `${slotKey(w)} ${line(w)}`))
        check(
          'the exceptions',
          shown.exceptions.every((e) => placed.has(`${slotKey(e)} ${line(e)}`))
        )
        const last = Math.max(
          ...slots(after)
            .filter((w) => !w.isCompleted)
            .map((w) => w.on)
        )
        check('the end date', shown.phaseTotal.endDate === iso(last))
      }
    }

    // To the check-in, whatever was done on the way
    for (let left = 80; !(await s.status())?.reassessmentPending; left--) {
      // In program order, as Today offers them: a repeat of a workout done
      // ahead of its week is a Redo
      const [next] = (await open()).sort((a, b) => a.week - b.week || a.day - b.day)
      if (!next || left === 0) {
        wrong.push(`seed ${seed}, ${weeksPerPhase} weeks: no check-in`)
        return { wrong, saved: 1 }
      }
      on = Math.max(on, next.on)
      await train(next)
    }
    const { sessions } = await s.everything()
    const counted = sessions.filter((x) => !x.redo && x.templateSnapshot?.phase === 'GPP').length
    const stats = (await s.status())!.completionStats!
    if (stats.completed !== stats.expected || stats.expected !== counted)
      wrong.push(
        `seed ${seed}, ${weeksPerPhase} weeks: ${stats.completed} of ${stats.expected}, ${counted} done`
      )
    return { wrong, saved: 1 }
  }

  it.each([4, 5, 8])(
    'in %i weeks',
    async (weeksPerPhase) => {
      const wrong: string[] = []
      let saved = 0
      for (let seed = FROM; seed < FROM + RUNS; seed++) {
        const result = await run(seed, weeksPerPhase).catch((error: unknown) => {
          throw new Error(`seed ${seed}, ${weeksPerPhase} weeks`, { cause: error })
        })
        wrong.push(...result.wrong)
        saved += result.saved
      }
      expect(wrong).toEqual([])
      expect(saved).toBeGreaterThan(RUNS / 2)
    },
    10_000 * SEEDS
  )
})
