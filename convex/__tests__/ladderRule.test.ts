/**
 * The rule behind the ladder, on random athletes and weights: every planned set
 * done always gets something harder, one set a rep short never takes the
 * exercise away, and ages 14 to 17 never get more than they have shown they can
 * do. The cases one by one: ladder.test.ts.
 */
import { api } from '../_generated/api'
import { parseDose } from '../doseUnits'
import type { HomeWeights } from '../homeWeights'
import { athlete, finish, start } from '../../jest/athleteFixture'

let seed = 1
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)]

/** Pounds and kilos, pairs and singles, sometimes an adjustable pair. */
function anyRack(): HomeWeights {
  const some = [10, 20, 25, 26.5, 35, 40, 44, 45, 50, 53, 60, 80].filter(() => random() < 0.25)
  return {
    dumbbell: {
      fixed: some.map((lb) => ({ lb, count: random() < 0.8 ? 2 : 1 })),
      ...(random() < 0.2 && { adjustable: { from: 5, to: pick([25, 47.5, 52.5]), count: 2 } }),
    },
    kettlebell: { fixed: random() < 0.3 ? [{ lb: 35, count: 1 }] : [] },
  }
}

/** Athletes in each group, five workouts each. Small groups: CI stops a test after 5 s. */
const ATHLETES = 10
const LEAST_MAX = { back_squat: 95, bench_press: 65, trap_bar_deadlift: 135 }
const HOME = { mode: 'home' as const, gear: ['dumbbell', 'kettlebell', 'bench', 'box'] }

const ages = ['14-17', '18-35'] as const
const groups = ages.flatMap((age) => [1, 2].map((group) => [age, group] as const))

async function anyAthlete(ageGroup: (typeof ages)[number]) {
  const a = await athlete(3)
  await a.t.run(async (ctx) => {
    const program = (await ctx.db.query('user_programs').first())!
    await ctx.db.patch(program._id, { ageGroup, equipmentSetup: HOME })
    await ctx.db.patch(program.intakeResponseId, { ageGroup })
  })
  for (const [exerciseSlug, least] of Object.entries(LEAST_MAX)) {
    const oneRepMax = least + 5 * Math.floor(random() * 40)
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug,
      oneRepMax,
      source: 'user_input',
    })
  }
  await a.me.mutation(api.userPrograms.setHomeWeights, { homeWeights: anyRack() })
  const rows = async () => {
    const templateId = a.ids.templates[0]
    const day = await a.me.query(api.programTemplates.getWorkoutWithScaling, { templateId })
    return day!.exercises.slice(1).map((row) => {
      const reps = parseDose(row.scaledReps)!.value
      const [from, to] = [row.repsFrom ?? reps, row.repsTo ?? reps]
      const lb = row.targetWeight ?? 0
      return {
        slug: row.exercise!.slug,
        sets: row.scaledSets,
        reps,
        from,
        to,
        lb,
        plan: row.ownedFit?.suggested,
        slow: !!row.ladder?.slow,
        text: `${row.exercise!.slug} ${from}–${to} @ ${lb} of ${JSON.stringify(row.ownedFit)}`,
        /** What it is worth as one rep (Epley). */
        max: (n: number, weight = lb) => weight * (1 + (n + 10 - row.rpeTarget!.min) / 30),
      }
    })
  }
  return { a, rows }
}

it.each(groups)(
  'always asks for more after a full workout, and forgives a missed rep: %s, group %i',
  async (age, group) => {
    // The same athletes in whatever order the tests run
    seed = group + 100 * ages.indexOf(age)
    const wrong: string[] = []
    const seen = { full: 0, short: 0, missed: 0 }
    for (let i = 0; i < ATHLETES; i++) {
      const { a, rows } = await anyAthlete(age)
      /** The most each lift has shown, as one rep. The first plan is the app's own. */
      const shown = new Map<string, number>()
      let now = await rows()
      for (let workout = 0; workout < 5; workout++) {
        const log: Record<string, [number, number][]> = {}
        const short = new Set<string>()
        for (const { slug, sets, reps, to, lb, plan, max } of now) {
          if (!lb && to === reps) continue
          log[slug] = Array.from({ length: sets }, () => [lb, to])
          // Few rows ask for the coach's reps or fewer, so miss those more often
          if (random() < (to <= reps ? 0.7 : 0.25)) {
            log[slug][0] = [lb, to - 1]
            short.add(slug)
          }
          const did = max(log[slug][0][1])
          shown.set(slug, Math.max(shown.get(slug) ?? max(reps, plan ?? 0), did))
        }
        await finish(a, await start(a, 0), log)
        const next = await rows()
        for (const [at, was] of now.entries()) {
          const is = next[at]
          const isShort = short.has(was.slug)
          const say = (what: string) =>
            wrong.push(`${what}: ${was.text}${isShort ? ', one rep short' : ''} → ${is.text}`)
          const limit = shown.get(is.slug)
          const isAgain = is.slug === was.slug && is.lb === was.lb
          if (age === '14-17' && is.plan !== undefined && is.lb && limit) {
            if (is.max(is.from) > limit + 1e-6) say('more than they showed')
            if (is.lb > is.plan && !(isAgain && is.to <= was.to + 1)) say('over the plan')
          }
          if (was.plan === undefined || !was.lb) continue
          if (!isShort) {
            seen.full++
            const isHarder =
              !isAgain || is.lb > was.lb || is.to > was.to || is.from > was.from || is.slow
            if (!isHarder || (is.slug === was.slug && is.lb < was.lb)) say('nothing harder')
            continue
          }
          seen.short++
          // It may be in another row now, in place of that row's own
          if (!next.some(({ slug, lb }) => slug === was.slug && lb)) say('taken away')
          if (!isAgain || was.to - 1 >= was.reps) continue
          seen.missed++
          if (is.to > Math.max(was.to - 1, Math.min(5, was.reps - 1)))
            say('more than the reps they did')
        }
        now = next
      }
    }
    expect(wrong).toEqual([])
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(5)
  }
)
