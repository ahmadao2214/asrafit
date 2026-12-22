import { convexTest } from 'convex-test'
import { ConvexError } from 'convex/values'
import schema from '../schema'
import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { isAccountMismatch } from '../../lib/accountMismatch'

// A write queued offline is sent as whoever is signed in by then. The app names
// the account it means, and the server refuses the write for any other.
const modules = convexModules()
const newTest = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof newTest>

const MEANT = 'user_a'
const OTHER = 'user_b'
const terms = { termsVersion: '2026-12-19', ageGroup: '18-35' as const }

async function setup() {
  const t = newTest()
  const sportId = await t.run(async (ctx) => {
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: [],
    })
    await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: [{ exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0 }],
    })
    for (const clerkId of [MEANT, OTHER])
      await ctx.db.insert('users', {
        clerkId,
        email: `${clerkId}@example.com`,
        name: 'Athlete',
        createdAt: 1,
      })
    return sportId
  })
  return { t, sportId }
}

const everyRow = (t: TestConvex) =>
  t.run(async (ctx) => {
    const all: Record<string, unknown[]> = {}
    for (const table of Object.keys(schema.tables))
      all[table] = await ctx.db.query(table as 'users').collect()
    return all
  })

type Caller = Pick<TestConvex, 'mutation'>
type Expected = { expectedClerkId?: string }
const WRITES: Record<string, (as: Caller, sportId: Id<'sports'>, e: Expected) => Promise<unknown>> =
  {
    recordTermsAcceptance: (as, _sportId, e) =>
      as.mutation(api.users.recordTermsAcceptance, { termsAcceptance: terms, ...e }),
    completeIntake: (as, sportId, e) =>
      as.mutation(api.userPrograms.completeIntake, {
        sportId,
        yearsOfExperience: 0,
        preferredTrainingDaysPerWeek: 3,
        ageGroup: '18-35',
        ...e,
      }),
    setGender: (as, _sportId, e) => as.mutation(api.users.setGender, { gender: 'female', ...e }),
  }

/** What the app gets: its client decodes the data convex-test leaves as JSON. */
const refusal = (write: Promise<unknown>) =>
  write.then(
    () => 'saved',
    (error: unknown) => {
      if (error instanceof ConvexError) error.data = JSON.parse(error.data)
      return error
    }
  )

describe.each(Object.entries(WRITES))('%s and the account the app means', (_name, write) => {
  it('saves for the account it names', async () => {
    const { t, sportId } = await setup()
    const before = await everyRow(t)
    await write(t.withIdentity({ subject: MEANT }), sportId, { expectedClerkId: MEANT })
    const after = await everyRow(t)
    expect(after).not.toEqual(before)
    // Row two is the other account.
    expect(after.users[1]).toEqual(before.users[1])
  })

  it.each([MEANT, ''])('writes nothing at all when it names %p and another calls', async (id) => {
    const { t, sportId } = await setup()
    const before = await everyRow(t)
    const error = await refusal(
      write(t.withIdentity({ subject: OTHER }), sportId, { expectedClerkId: id })
    )
    expect(error).toBeInstanceOf(ConvexError)
    expect(isAccountMismatch(error)).toBe(true)
    expect(await everyRow(t)).toEqual(before)
  })

  it('says so to an account with no row of its own yet', async () => {
    const { t, sportId } = await setup()
    const error = await refusal(
      write(t.withIdentity({ subject: 'user_new' }), sportId, { expectedClerkId: MEANT })
    )
    expect(isAccountMismatch(error)).toBe(true)
  })

  it('gives nobody access by naming an account', async () => {
    const { t, sportId } = await setup()
    const before = await everyRow(t)
    await expect(write(t, sportId, { expectedClerkId: MEANT })).rejects.toThrow('Not authenticated')
    expect(await everyRow(t)).toEqual(before)
  })

  it('saves for the caller when an older app names nobody', async () => {
    const { t, sportId } = await setup()
    const before = await everyRow(t)
    await write(t.withIdentity({ subject: OTHER }), sportId, {})
    const after = await everyRow(t)
    expect(after.users[0]).toEqual(before.users[0])
    expect(after).not.toEqual(before)
  })
})

describe('createUser', () => {
  it('makes no account for anyone but the caller, in words the app knows', async () => {
    const { t } = await setup()
    const before = await everyRow(t)
    const error = await refusal(
      t.withIdentity({ subject: 'user_new' }).mutation(api.users.createUser, {
        clerkId: 'user_c',
        email: 'c@example.com',
        name: 'Cam',
        role: 'client',
        termsAcceptance: terms,
      })
    )
    expect(isAccountMismatch(error)).toBe(true)
    expect(await everyRow(t)).toEqual(before)
  })
})
