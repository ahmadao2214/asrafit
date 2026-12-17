/**
 * #303 rehearsal: what happens to an athlete's Convex data when their Clerk
 * user ID changes (dev instance -> production instance).
 *
 * In-memory Convex fixtures only. No Clerk, no deployment, no migration code:
 * `planIdentityMapping` / `applyIdentityMapping` below are a test-only model of
 * the one-off mapping mutation the cutover doc proposes, so its rules can be
 * pinned down before anyone writes the real one. Production code is untouched;
 * every read goes through the real public queries (getCurrentUser,
 * getCurrentUserProgram, getHistory) and the real webhook route.
 *
 * Fixture IDs are fake and carry the instance in the name (`dev_` / `prod_`).
 *
 * Tests named "UNSAFE (dual issuer)" model a deployment that trusts both Clerk
 * instances at once. They are the reason that path was removed:
 * convex/auth.config.ts trusts one issuer, and the cutover doc stops before
 * any live switch until old builds are retired or a separately engineered
 * compatibility path exists. `withIdentity` stands in for a token the second
 * issuer would have produced; no real deployment accepts it.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { signSvixPayload } from '../clerkWebhook'
import { convexModules } from '../../jest/convexModules'
import authConfig from '../auth.config'
import fs from 'node:fs'
import path from 'node:path'
import type { Doc, Id } from '../_generated/dataModel'

const modules = convexModules()

const DEV_ISSUER = 'https://dev-instance.clerk.test'
const PROD_ISSUER = 'https://prod-instance.clerk.test'
const SECRET = `whsec_${Buffer.from('identity-transition-test-signing-k').toString('base64')}`

type Pair = { oldId: string; newId: string }
type UserRow = Pick<Doc<'users'>, '_id' | 'clerkId'>

type MappingPlan =
  | {
      ok: true
      moves: Array<{ userId: Id<'users'>; oldId: string; newId: string }>
      unmatched: string[]
    }
  | { ok: false; problems: string[] }

/**
 * The rules the real mapping mutation must enforce, as a pure function.
 * Exact ID pairs only; anything ambiguous stops the whole run (no partial
 * migration), because a half-applied mapping is harder to reverse than none.
 */
function planIdentityMapping(rows: UserRow[], pairs: Pair[]): MappingPlan {
  const problems: string[] = []
  const byClerk = new Map<string, UserRow[]>()
  for (const row of rows) byClerk.set(row.clerkId, [...(byClerk.get(row.clerkId) ?? []), row])

  const seenOld = new Set<string>()
  const seenNew = new Set<string>()
  const olds = new Set(pairs.map((p) => p.oldId))
  for (const { oldId, newId } of pairs) {
    if (oldId === newId) problems.push(`identity pair for ${oldId}`)
    if (seenOld.has(oldId)) problems.push(`old id twice: ${oldId}`)
    if (seenNew.has(newId)) problems.push(`two old ids map to ${newId}`)
    seenOld.add(oldId)
    seenNew.add(newId)
    // A new id that is also an old id would make the result depend on order.
    if (olds.has(newId)) problems.push(`chained pair through ${newId}`)

    const source = byClerk.get(oldId) ?? []
    if (source.length > 1) problems.push(`${source.length} users rows for ${oldId}`)
    if (source.length === 0) problems.push(`no users row for ${oldId}`)
    // The athlete already has a row on the new instance: a duplicate account.
    if ((byClerk.get(newId) ?? []).length > 0)
      problems.push(`users row already exists for ${newId}`)
  }
  if (problems.length > 0) return { ok: false, problems }

  const moves = pairs.map(({ oldId, newId }) => ({
    userId: byClerk.get(oldId)![0]._id,
    oldId,
    newId,
  }))
  const unmatched = rows.map((r) => r.clerkId).filter((id) => !seenOld.has(id))
  return { ok: true, moves, unmatched }
}

const makeConvex = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof makeConvex>

let current: TestConvex | null = null

async function applyIdentityMapping(t: TestConvex, pairs: Pair[]) {
  return await t.run(async (ctx) => {
    const rows = (await ctx.db.query('users').collect()).map(({ _id, clerkId }) => ({
      _id,
      clerkId,
    }))
    const plan = planIdentityMapping(rows, pairs)
    if (plan.ok) {
      for (const move of plan.moves) await ctx.db.patch(move.userId, { clerkId: move.newId })
    }
    return plan
  })
}

const reverse = (pairs: Pair[]): Pair[] =>
  pairs.map(({ oldId, newId }) => ({ oldId: newId, newId: oldId }))

/** An athlete with a plan, one completed workout (History) and set preferences. */
async function seedAthlete(t: TestConvex, clerkId: string, n: number) {
  return await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', {
      name: `Sport ${n}`,
      gppCategoryId: 2,
    })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: `goblet_squat_${n}`,
      tags: ['squat'],
    })
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Moderate',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: [
        {
          exerciseId,
          sets: 2,
          reps: '10',
          restSeconds: 60,
          orderIndex: 0,
          section: 'main' as const,
        },
      ],
    })
    const userId = await ctx.db.insert('users', {
      email: `athlete${n}@example.com`,
      name: `Athlete ${n}`,
      clerkId,
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
      analyticsOptOut: true,
      termsAcceptedAt: now,
      termsVersion: 'test-terms',
    })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      intakeType: 'initial',
      completedAt: now,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      currentPhase: 'GPP',
      currentWeek: 2,
      currentDay: 3,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    const sessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId,
      templateId,
      userProgramId,
      startedAt: now - 3_600_000,
      completedAt: now - 1_200_000,
      totalDurationSeconds: 40 * 60,
      status: 'completed',
      templateSnapshot: {
        name: 'Lower Body Foundation',
        phase: 'GPP',
        week: 1,
        day: 1,
        workoutDate: now - 3_600_000,
      },
      exercises: [
        {
          exerciseId,
          completed: true,
          skipped: false,
          sets: [{ completed: true, skipped: false, repsCompleted: 10, weight: 35 }],
        },
      ],
    })
    return { userId, userProgramId, sessionId }
  })
}

/** What the app shows the signed-in athlete: account, settings, plan, History. */
async function seenBy(t: TestConvex, subject: string, issuer = PROD_ISSUER) {
  const as = t.withIdentity({
    subject,
    issuer,
    email: 'shared@example.com',
    emailVerified: true,
  })
  const user = await as.query(api.users.getCurrentUser, {})
  const program = await as.query(api.userPrograms.getCurrentUserProgram, {})
  const history = await as.query(api.gppWorkoutSessions.getHistory, {})
  return {
    userId: user?._id ?? null,
    analyticsOptOut: user?.analyticsOptOut ?? null,
    termsVersion: user?.termsVersion ?? null,
    programId: program?._id ?? null,
    week: program ? `${program.currentPhase} w${program.currentWeek} d${program.currentDay}` : null,
    historyIds: history.map((s) => s._id),
  }
}

async function usersWithClerkId(t: TestConvex, clerkId: string) {
  return await t.run((ctx) =>
    ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', clerkId))
      .collect()
  )
}

/** The fallback every installed build has: no users row -> createUser. */
async function signUpAs(t: TestConvex, subject: string, issuer = PROD_ISSUER) {
  return await t
    .withIdentity({
      subject,
      issuer,
      email: 'shared@example.com',
      emailVerified: true,
    })
    .mutation(api.users.createUser, {
      email: 'shared@example.com',
      name: 'Athlete',
      role: 'client',
      clerkId: subject,
    })
}

async function webhookDelete(t: TestConvex, clerkId: string, secret = SECRET) {
  const body = JSON.stringify({
    type: 'user.deleted',
    object: 'event',
    data: { id: clerkId, deleted: true },
  })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = await signSvixPayload(secret, 'msg_rehearsal', timestamp, body)
  return await t.fetch('/clerk-webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'svix-id': 'msg_rehearsal',
      'svix-timestamp': timestamp,
      'svix-signature': `v1,${signature}`,
    },
    body,
  })
}

function setup() {
  const t = makeConvex()
  current = t
  return t
}

const saved = { ...process.env }
beforeEach(() => {
  jest.useFakeTimers({
    doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
  })
  process.env.CLERK_WEBHOOK_SECRET = SECRET
  delete process.env.POSTHOG_PERSONAL_API_KEY
  delete process.env.POSTHOG_PROJECT_ID
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  if (current) await current.finishAllScheduledFunctions(jest.runAllTimers)
  current = null
  jest.useRealTimers()
  jest.restoreAllMocks()
  process.env = { ...saved }
})

describe('identity transition: fresh and returning accounts', () => {
  it('a fresh production account creates one empty users row', async () => {
    const t = setup()
    await signUpAs(t, 'prod_fresh')
    const seen = await seenBy(t, 'prod_fresh')
    expect(seen.userId).not.toBeNull()
    expect(seen.programId).toBeNull()
    expect(seen.historyIds).toEqual([])
    expect(await usersWithClerkId(t, 'prod_fresh')).toHaveLength(1)
  })

  it('UNSAFE without the mapping: a returning athlete on a new ID looks brand new', async () => {
    const t = setup()
    const athlete = await seedAthlete(t, 'dev_returning', 1)

    // Same person, production instance, new ID, no mapping run.
    const before = await seenBy(t, 'prod_returning')
    expect(before).toEqual({
      userId: null,
      analyticsOptOut: null,
      termsVersion: null,
      programId: null,
      week: null,
      historyIds: [],
    })

    // The app's fallback creates a second, empty account; the old one is orphaned.
    await signUpAs(t, 'prod_returning')
    const after = await seenBy(t, 'prod_returning')
    expect(after.userId).not.toBe(athlete.userId)
    expect(after.historyIds).toEqual([])
    expect(after.analyticsOptOut).toBeNull() // opt-out did not carry over
    const total = await t.run(async (ctx) => (await ctx.db.query('users').collect()).length)
    expect(total).toBe(2)
  })
})

describe('identity transition: exact trusted pairs', () => {
  it('moves only the paired row and keeps History, settings and plan', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    const b = await seedAthlete(t, 'dev_b', 2)
    const beforeA = await seenBy(t, 'dev_a', DEV_ISSUER)

    const plan = await applyIdentityMapping(t, [{ oldId: 'dev_a', newId: 'prod_a' }])
    expect(plan).toEqual({
      ok: true,
      moves: [{ userId: a.userId, oldId: 'dev_a', newId: 'prod_a' }],
      unmatched: ['dev_b'],
    })

    const afterA = await seenBy(t, 'prod_a')
    expect(afterA).toEqual(beforeA)
    expect(afterA.userId).toBe(a.userId)
    expect(afterA.programId).toBe(a.userProgramId)
    expect(afterA.historyIds).toEqual([a.sessionId])
    expect(afterA.analyticsOptOut).toBe(true)
    expect(afterA.termsVersion).toBe('test-terms')

    // The unpaired athlete is untouched and reported, never guessed.
    expect((await seenBy(t, 'dev_b', DEV_ISSUER)).historyIds).toEqual([b.sessionId])
    // A second athlete can't see the first one's data.
    expect((await seenBy(t, 'prod_b')).historyIds).toEqual([])

    // A returning sign-in after the move does not create a second row.
    await expect(signUpAs(t, 'prod_a')).rejects.toThrow('User already exists')
    expect(await usersWithClerkId(t, 'prod_a')).toHaveLength(1)
  })

  it('rollback: the reversed pairs restore the old IDs and the old build sees everything', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    const pairs = [{ oldId: 'dev_a', newId: 'prod_a' }]
    const before = await seenBy(t, 'dev_a', DEV_ISSUER)

    expect((await applyIdentityMapping(t, pairs)).ok).toBe(true)
    expect((await applyIdentityMapping(t, reverse(pairs))).ok).toBe(true)

    expect(await seenBy(t, 'dev_a', DEV_ISSUER)).toEqual(before)
    expect((await seenBy(t, 'prod_a')).userId).toBeNull()
    expect((await usersWithClerkId(t, 'dev_a'))[0]._id).toBe(a.userId)
  })

  it('running the same mapping twice refuses the second run instead of doing anything', async () => {
    const t = setup()
    await seedAthlete(t, 'dev_a', 1)
    const pairs = [{ oldId: 'dev_a', newId: 'prod_a' }]
    expect((await applyIdentityMapping(t, pairs)).ok).toBe(true)
    expect(await applyIdentityMapping(t, pairs)).toEqual({
      ok: false,
      problems: ['no users row for dev_a', 'users row already exists for prod_a'],
    })
  })
})

describe('identity transition: collisions and duplicate accounts', () => {
  it('refuses when the athlete already made a production account, and changes nothing', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    await signUpAs(t, 'prod_a') // signed up on the new build before the import

    const plan = await applyIdentityMapping(t, [{ oldId: 'dev_a', newId: 'prod_a' }])
    expect(plan).toEqual({
      ok: false,
      problems: ['users row already exists for prod_a'],
    })
    expect((await usersWithClerkId(t, 'dev_a'))[0]._id).toBe(a.userId)
    // They see the empty duplicate until someone handles it by hand.
    expect((await seenBy(t, 'prod_a')).historyIds).toEqual([])
  })

  it('refuses ambiguous mapping files as a whole, so nothing is half-applied', async () => {
    const t = setup()
    await seedAthlete(t, 'dev_a', 1)
    await seedAthlete(t, 'dev_b', 2)
    const cases: Array<[string, Pair[]]> = [
      [
        'two old ids, one new id',
        [
          { oldId: 'dev_a', newId: 'prod_x' },
          { oldId: 'dev_b', newId: 'prod_x' },
        ],
      ],
      [
        'one old id twice',
        [
          { oldId: 'dev_a', newId: 'prod_a' },
          { oldId: 'dev_a', newId: 'prod_a2' },
        ],
      ],
      [
        'swap / chain',
        [
          { oldId: 'dev_a', newId: 'dev_b' },
          { oldId: 'dev_b', newId: 'prod_b' },
        ],
      ],
      [
        'unknown old id next to a good pair',
        [
          { oldId: 'dev_a', newId: 'prod_a' },
          { oldId: 'dev_missing', newId: 'prod_missing' },
        ],
      ],
    ]
    for (const [label, pairs] of cases) {
      const plan = await applyIdentityMapping(t, pairs)
      expect({ label, ok: plan.ok }).toEqual({ label, ok: false })
    }
    expect(await usersWithClerkId(t, 'dev_a')).toHaveLength(1)
    expect(await usersWithClerkId(t, 'dev_b')).toHaveLength(1)
    expect(await usersWithClerkId(t, 'prod_a')).toHaveLength(0)
  })

  it('two users rows on one clerkId (no unique index) are refused, not resolved by .first()', async () => {
    const t = setup()
    await seedAthlete(t, 'dev_a', 1)
    await seedAthlete(t, 'dev_a', 2)
    expect(await applyIdentityMapping(t, [{ oldId: 'dev_a', newId: 'prod_a' }])).toEqual({
      ok: false,
      problems: ['2 users rows for dev_a'],
    })
  })
})

describe('identity transition: old clients and old webhooks', () => {
  it("UNSAFE (dual issuer): after the mapping, an old build's token no longer finds its data", async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    await applyIdentityMapping(t, [{ oldId: 'dev_a', newId: 'prod_a' }])

    // If the deployment trusted the old issuer too, the old build's token would
    // be accepted, but the lookup is by subject only, still the dev ID.
    const oldBuild = await seenBy(t, 'dev_a', DEV_ISSUER)
    expect(oldBuild.userId).toBeNull()
    expect(oldBuild.historyIds).toEqual([])

    // Its fallback then creates an empty row under the old ID...
    await signUpAs(t, 'dev_a', DEV_ISSUER)
    expect(await usersWithClerkId(t, 'dev_a')).toHaveLength(1)
    // ...which makes the documented rollback collide.
    expect(await applyIdentityMapping(t, reverse([{ oldId: 'dev_a', newId: 'prod_a' }]))).toEqual({
      ok: false,
      problems: ['users row already exists for dev_a'],
    })
    // The migrated data is still intact under the new ID.
    expect((await seenBy(t, 'prod_a')).historyIds).toEqual([a.sessionId])
  })

  it('UNSAFE (dual issuer): lookups ignore the issuer, so the same subject from either instance reaches the same row', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    expect((await seenBy(t, 'dev_a', DEV_ISSUER)).userId).toBe(a.userId)
    expect((await seenBy(t, 'dev_a', PROD_ISSUER)).userId).toBe(a.userId)
  })

  it('old-instance user.deleted after the mapping purges nothing (the row moved)', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    await applyIdentityMapping(t, [{ oldId: 'dev_a', newId: 'prod_a' }])

    const response = await webhookDelete(t, 'dev_a')
    expect(response.status).toBe(200)
    expect((await seenBy(t, 'prod_a')).historyIds).toEqual([a.sessionId])
  })

  it('UNSAFE: old-instance user.deleted for an unmigrated or rolled-back athlete purges their data', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    const pairs = [{ oldId: 'dev_a', newId: 'prod_a' }]
    await applyIdentityMapping(t, pairs)
    await applyIdentityMapping(t, reverse(pairs)) // rollback: the row is back on dev_a

    // e.g. cleaning up the dev instance after a rollback, with the dev
    // endpoint's secret on this deployment
    const response = await webhookDelete(t, 'dev_a')
    expect(response.status).toBe(200)
    expect(await t.run((ctx) => ctx.db.get(a.userId))).toBeNull()
  })

  it('a webhook signed with the other instance endpoint secret is rejected (one secret per deployment)', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    const otherSecret = `whsec_${Buffer.from('old-instance-endpoint-signing-key').toString('base64')}`
    const response = await webhookDelete(t, 'dev_a', otherSecret)
    expect(response.status).toBe(401)
    expect(await t.run((ctx) => ctx.db.get(a.userId))).not.toBeNull()
  })
})

describe('identity transition: why dual issuer cannot ship', () => {
  it('convex/auth.config.ts trusts exactly one Clerk issuer', () => {
    expect(authConfig.providers).toHaveLength(1)
    expect(authConfig.providers[0].applicationID).toBe('convex')
    const source = fs.readFileSync(path.join(__dirname, '..', 'auth.config.ts'), 'utf8')
    // One issuer variable: no second, transition or fallback issuer.
    expect([...new Set(source.match(/process\.env\.[A-Z_]+/g))]).toEqual([
      'process.env.CLERK_JWT_ISSUER_DOMAIN',
    ])
  })

  it('UNSAFE (dual issuer): deleteMyAccount from an old build after the mapping deletes neither the data nor the new Clerk account', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'dev_a', 1)
    await applyIdentityMapping(t, [{ oldId: 'dev_a', newId: 'prod_a' }])

    // The deployment holds the production instance's secret key. Clerk's
    // production API has no dev_a, so it answers 404, which deleteMyAccount
    // reads as "already deleted".
    const fakeSecret = 'sk_test_identity_transition_fake'
    process.env.CLERK_SECRET_KEY = fakeSecret
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }))

    const result = await t
      .withIdentity({
        subject: 'dev_a',
        issuer: DEV_ISSUER,
        email: 'shared@example.com',
        emailVerified: true,
      })
      .action(api.users.deleteMyAccount, {})

    // The athlete is told the account is gone...
    expect(result).toEqual({ deleted: true })
    // ...but only dev_a was asked for, never the production account...
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = String(fetchMock.mock.calls[0][0])
    expect(url.endsWith('/users/dev_a')).toBe(true)
    // ...and the purge by dev_a found nothing: the remapped data is all still here.
    const after = await seenBy(t, 'prod_a')
    expect(after.userId).toBe(a.userId)
    expect(after.historyIds).toEqual([a.sessionId])
    expect(after.programId).toBe(a.userProgramId)

    // Nothing logged carries the key.
    const logged = JSON.stringify(
      (console.error as jest.Mock).mock.calls.concat((console.warn as jest.Mock).mock.calls)
    )
    expect(logged.includes(fakeSecret)).toBe(false)
  })
})
