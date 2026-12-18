import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import { SPORTS } from '../seedData'
import { convexModules } from '../../jest/convexModules'

const modules = convexModules()

/** A deployment seeded before Pickleball existed, as production is. */
async function seededBeforePickleball() {
  const t = convexTest(schema, modules)
  await t.run(async (ctx) => {
    for (const sport of SPORTS) {
      if (sport.name !== 'Pickleball') await ctx.db.insert('sports', sport)
    }
  })
  return t
}

describe('seedSports', () => {
  it('adds only Pickleball to an older catalog, in category 3, and nothing on a rerun', async () => {
    const t = await seededBeforePickleball()
    const before = await t.query(api.sports.list, {})

    expect(await t.mutation(internal.seed.seedSports, {})).toEqual({
      created: 1,
      skipped: SPORTS.length - 1,
      total: SPORTS.length,
    })
    expect(await t.mutation(internal.seed.seedSports, {})).toEqual({
      created: 0,
      skipped: SPORTS.length,
      total: SPORTS.length,
    })

    const after = await t.query(api.sports.list, {})
    expect(after.filter((sport) => sport.name === 'Pickleball')).toEqual([
      expect.objectContaining({ gppCategoryId: 3 }),
    ])
    // Existing rows, which athletes' programs point at, are untouched.
    expect(after.filter((sport) => sport.name !== 'Pickleball')).toEqual(before)
  })

  it.each(['14-17', '18-35', '36+'] as const)(
    'gives a %s Pickleball athlete a category 3 program',
    async (ageGroup) => {
      const t = await seededBeforePickleball()
      await t.mutation(internal.seed.seedSports, {})
      await t.mutation(internal.seed.seedExercises, {})
      await t.mutation(internal.generateTemplates.regenerateCategoryTemplates, { categoryId: 3 })
      const clerkId = `pickleball-${ageGroup}`
      await t.run((ctx) =>
        ctx.db.insert('users', {
          clerkId,
          email: 'athlete@example.com',
          name: 'Athlete',
          role: 'client',
          createdAt: 0,
        })
      )
      const sports = await t.query(api.sports.list, {})
      const pickleball = sports.find((sport) => sport.name === 'Pickleball')
      if (!pickleball) throw new Error('Pickleball was not seeded')
      await t.withIdentity({ subject: clerkId }).mutation(api.userPrograms.completeIntake, {
        sportId: pickleball._id,
        yearsOfExperience: 0,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays: [1, 3, 5],
        ageGroup,
      })
      const programs = await t.run((ctx) => ctx.db.query('user_programs').collect())
      expect(programs).toEqual([
        expect.objectContaining({ gppCategoryId: 3, ageGroup, currentPhase: 'GPP' }),
      ])
    }
  )
})
