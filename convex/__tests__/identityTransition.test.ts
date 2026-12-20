/**
 * #303 rehearsal: what happens to an athlete's Convex data when their Clerk
 * user ID changes (dev instance -> production instance).
 *
 * In-memory fixtures only. Exercise the internal dry run and mutation, the
 * public account, program and History queries, and the signed webhook route.
 * No Clerk or deployment. All subjects and keys are synthetic.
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
import { api, internal } from '../_generated/api'
import { signSvixPayload } from '../clerkWebhook'
import { convexModules } from '../../jest/convexModules'
import authConfig from '../auth.config'
import fs from 'node:fs'
import path from 'node:path'
import type { Id } from '../_generated/dataModel'
import type { FunctionArgs } from 'convex/server'

const modules = convexModules()

const DEV_ISSUER = 'https://dev-instance.clerk.test'
const PROD_ISSUER = 'https://prod-instance.clerk.test'
const SECRET = `whsec_${Buffer.from('identity-transition-test-signing-k').toString('base64')}`

const makeConvex = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof makeConvex>

let current: TestConvex | null = null

const { dryRunIdentityMapping, applyIdentityMapping } = internal.migrations
type Pair = FunctionArgs<typeof applyIdentityMapping>['pairs'][number]

function pairA(userId: Id<'users'>): Pair {
  return { userId, oldId: 'user_DevA', newId: 'user_ProdA' }
}

function pairB(userId: Id<'users'>): Pair {
  return { userId, oldId: 'user_DevB', newId: 'user_ProdB' }
}

function reverse(pairs: Pair[]) {
  return pairs.map(({ userId, oldId, newId }) => ({ userId, oldId: newId, newId: oldId }))
}

function allUsers(t: TestConvex) {
  return t.run((ctx) => ctx.db.query('users').collect())
}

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
    expect(await allUsers(t)).toHaveLength(2)
  })
})

describe('identity transition: exact trusted pairs', () => {
  it('dry run counts unpaired rows without writing or exposing IDs, then moves only reviewed rows', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const before = await allUsers(t)
    const pairs = [pairA(a.userId)]
    expect(await t.query(dryRunIdentityMapping, { pairs })).toEqual({
      ready: false,
      matched: 1,
      unmatched: 1,
    })
    await expect(t.mutation(applyIdentityMapping, { pairs })).rejects.toThrow('Unmatched users')
    await expect(
      t.mutation(applyIdentityMapping, {
        pairs,
        unmatchedUsers: [{ userId: a.userId, clerkId: 'user_DevA' }],
      })
    ).rejects.toThrow('Unmatched users')

    const args = { pairs, unmatchedUsers: [{ userId: b.userId, clerkId: 'user_DevB' }] }
    const summary = { ready: true, matched: 1, unmatched: 1 }
    expect(await t.query(dryRunIdentityMapping, args)).toEqual(summary)
    expect(await allUsers(t)).toEqual(before)
    expect(await t.mutation(applyIdentityMapping, args)).toEqual(summary)
    expect(await allUsers(t)).toEqual(
      before.map((user) => (user._id === a.userId ? { ...user, clerkId: 'user_ProdA' } : user))
    )
    expect((await seenBy(t, 'user_DevB', DEV_ISSUER)).historyIds).toEqual([b.sessionId])
    expect((await seenBy(t, 'user_ProdB')).historyIds).toEqual([])
  })

  it('rejects a stale exclusion during cutover and rollback even if the Convex row is unchanged', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const argsA = {
      pairs: [pairA(a.userId)],
      unmatchedUsers: [{ userId: b.userId, clerkId: 'user_DevB' }],
    }
    const argsB = {
      pairs: [pairB(b.userId)],
      unmatchedUsers: [{ userId: a.userId, clerkId: 'user_DevA' }],
    }
    expect((await t.query(dryRunIdentityMapping, argsA)).ready).toBe(true)
    await t.mutation(applyIdentityMapping, argsB)
    const before = await allUsers(t)
    expect((await t.query(dryRunIdentityMapping, argsA)).ready).toBe(false)
    await expect(t.mutation(applyIdentityMapping, argsA)).rejects.toThrow('Unmatched users')
    expect(await allUsers(t)).toEqual(before)

    await t.mutation(applyIdentityMapping, {
      ...argsA,
      unmatchedUsers: [{ userId: b.userId, clerkId: 'user_ProdB' }],
    })
    const rollback = {
      ...argsA,
      pairs: [{ userId: a.userId, oldId: 'user_ProdA', newId: 'user_DevA' }],
    }
    expect((await t.query(dryRunIdentityMapping, rollback)).ready).toBe(false)
    await expect(t.mutation(applyIdentityMapping, rollback)).rejects.toThrow('Unmatched users')
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
    expect((await seenBy(t, 'user_ProdB')).historyIds).toEqual([b.sessionId])
  })

  it('two returning athletes keep separate History, plans and settings through cutover and rollback', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const pairs = [pairA(a.userId), pairB(b.userId)]
    const users = await allUsers(t)
    const beforeA = await seenBy(t, 'user_DevA', DEV_ISSUER)
    const beforeB = await seenBy(t, 'user_DevB', DEV_ISSUER)
    expect(beforeA).toMatchObject({
      userId: a.userId,
      programId: a.userProgramId,
      historyIds: [a.sessionId],
      analyticsOptOut: true,
      termsVersion: 'test-terms',
    })
    expect(beforeB.historyIds).toEqual([b.sessionId])

    const summary = { ready: true, matched: 2, unmatched: 0 }
    expect(await t.query(dryRunIdentityMapping, { pairs })).toEqual(summary)
    expect(await t.mutation(applyIdentityMapping, { pairs })).toEqual(summary)
    expect(await seenBy(t, 'user_ProdA')).toEqual(beforeA)
    expect(await seenBy(t, 'user_ProdB')).toEqual(beforeB)
    await expect(signUpAs(t, 'user_ProdA')).rejects.toThrow('User already exists')
    expect(await allUsers(t)).toHaveLength(2)

    const asA = t.withIdentity({ subject: 'user_ProdA', issuer: PROD_ISSUER })
    const review = api.gppWorkoutSessions.getCompletedSessionReview
    expect(await asA.query(review, { sessionId: a.sessionId })).toMatchObject({
      _id: a.sessionId,
      exercises: [{ sets: [{ repsCompleted: 10, weight: 35 }] }],
    })
    expect(await asA.query(review, { sessionId: b.sessionId })).toBeNull()
    expect(await asA.query(api.users.getCurrentUser, { clerkId: 'user_ProdB' })).toBeNull()
    await expect(
      asA.mutation(api.users.updateUser, { userId: b.userId, name: 'Changed' })
    ).rejects.toThrow('only update your own profile')

    const rollback = { pairs: reverse(pairs) }
    expect(await t.query(dryRunIdentityMapping, rollback)).toEqual(summary)
    expect(await t.mutation(applyIdentityMapping, rollback)).toEqual(summary)
    expect(await allUsers(t)).toEqual(users)
    expect(await seenBy(t, 'user_DevA', DEV_ISSUER)).toEqual(beforeA)
    expect(await seenBy(t, 'user_DevB', DEV_ISSUER)).toEqual(beforeB)
    expect((await seenBy(t, 'user_ProdA')).userId).toBeNull()
    expect((await seenBy(t, 'user_ProdB')).historyIds).toEqual([])
  })

  it('rejects an already applied mapping', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const pairs = [pairA(a.userId)]
    await t.mutation(applyIdentityMapping, { pairs })
    await expect(t.mutation(applyIdentityMapping, { pairs })).rejects.toThrow(
      'Destination occupied'
    )
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
  })

  it('refuses rollback if a mapped subject now belongs to a different row', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const pairs = [pairA(a.userId), pairB(b.userId)]
    await t.mutation(applyIdentityMapping, { pairs })
    await t.run(async (ctx) => {
      await ctx.db.patch(a.userId, { clerkId: 'user_ProdB' })
      await ctx.db.patch(b.userId, { clerkId: 'user_ProdA' })
    })
    const before = await allUsers(t)
    await expect(t.mutation(applyIdentityMapping, { pairs: reverse(pairs) })).rejects.toThrow(
      'Source mismatch'
    )
    expect(await allUsers(t)).toEqual(before)
  })
})

describe('identity transition: collisions and duplicate accounts', () => {
  it('rechecks every destination after dry run and refuses a late signup without partial writes', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const pairs = [pairA(a.userId), pairB(b.userId)]
    expect((await t.query(dryRunIdentityMapping, { pairs })).ready).toBe(true)
    await signUpAs(t, 'user_ProdB')
    const before = await allUsers(t)
    await expect(t.mutation(applyIdentityMapping, { pairs })).rejects.toThrow(
      'Destination occupied at pair 2'
    )
    expect(await allUsers(t)).toEqual(before)
    expect((await seenBy(t, 'user_ProdB')).historyIds).toEqual([])
  })

  it('rejects empty, malformed, repeated, chained, cyclic and mismatched pairs in both paths', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const before = await allUsers(t)
    const first = pairA(a.userId)
    const second = pairB(b.userId)
    const cases: [Pair[], string][] = [
      [[], 'Empty identity mapping'],
      // @ts-expect-error File input is untyped. The server must require both endpoints.
      [[first, { userId: b.userId, oldId: second.oldId }], 'Missing required field'],
      [[first, { ...second, newId: '' }], 'Invalid Clerk ID'],
      [[first, { ...second, oldId: ' user_DevB' }], 'Invalid Clerk ID'],
      [[first, { ...second, newId: 'shared@example.com' }], 'Invalid Clerk ID'],
      [[first, { ...second, newId: second.oldId }], 'Repeated Clerk ID'],
      [[first, { ...second, oldId: first.oldId }], 'Repeated Clerk ID'],
      [[first, { ...second, newId: first.newId }], 'Repeated Clerk ID'],
      [[first, { ...second, newId: first.oldId }], 'Repeated Clerk ID'],
      [
        [
          { ...first, newId: second.oldId },
          { ...second, newId: first.oldId },
        ],
        'Repeated Clerk ID',
      ],
      [[first, { ...second, oldId: 'user_Missing' }], 'Source mismatch'],
      [[first, { ...second, userId: a.userId }], 'Source mismatch'],
    ]
    for (const [pairs, reason] of cases) {
      await expect(t.query(dryRunIdentityMapping, { pairs })).rejects.toThrow(reason)
      await expect(t.mutation(applyIdentityMapping, { pairs })).rejects.toThrow(reason)
      expect(await allUsers(t)).toEqual(before)
    }
  })

  it('refuses duplicate users rows even when the snapshot names one of them', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const duplicate = await seedAthlete(t, 'user_DevA', 2)
    const before = await allUsers(t)
    const args = {
      pairs: [pairA(a.userId)],
      unmatchedUsers: [{ userId: duplicate.userId, clerkId: 'user_DevA' }],
    }
    await expect(t.query(dryRunIdentityMapping, args)).rejects.toThrow('Ambiguous Clerk ID')
    await expect(t.mutation(applyIdentityMapping, args)).rejects.toThrow('Ambiguous Clerk ID')
    expect(await allUsers(t)).toEqual(before)
  })
})

describe('identity transition: old clients and old webhooks', () => {
  it("UNSAFE (dual issuer): after the mapping, an old build's token no longer finds its data", async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    await t.mutation(applyIdentityMapping, { pairs: [pairA(a.userId)] })

    // If the deployment trusted the old issuer too, the old build's token would
    // be accepted, but the lookup is by subject only, still the dev ID.
    const oldBuild = await seenBy(t, 'user_DevA', DEV_ISSUER)
    expect(oldBuild.userId).toBeNull()
    expect(oldBuild.historyIds).toEqual([])

    // Its fallback then creates an empty row under the old ID...
    await signUpAs(t, 'user_DevA', DEV_ISSUER)
    expect(await usersWithClerkId(t, 'user_DevA')).toHaveLength(1)
    // ...which makes the documented rollback collide.
    await expect(
      t.mutation(applyIdentityMapping, { pairs: reverse([pairA(a.userId)]) })
    ).rejects.toThrow('Destination occupied')
    // The migrated data is still intact under the new ID.
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
  })

  it('UNSAFE (dual issuer): lookups ignore the issuer, so the same subject from either instance reaches the same row', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    expect((await seenBy(t, 'user_DevA', DEV_ISSUER)).userId).toBe(a.userId)
    expect((await seenBy(t, 'user_DevA', PROD_ISSUER)).userId).toBe(a.userId)
  })

  it('old-instance user.deleted after the mapping purges nothing (the row moved)', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    await t.mutation(applyIdentityMapping, { pairs: [pairA(a.userId)] })

    const response = await webhookDelete(t, 'user_DevA')
    expect(response.status).toBe(200)
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
  })

  it('UNSAFE: old-instance user.deleted for an unmigrated or rolled-back athlete purges their data', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const pairs = [pairA(a.userId)]
    await t.mutation(applyIdentityMapping, { pairs })
    await t.mutation(applyIdentityMapping, { pairs: reverse(pairs) }) // rollback: the row is back on user_DevA

    // e.g. cleaning up the dev instance after a rollback, with the dev
    // endpoint's secret on this deployment
    const response = await webhookDelete(t, 'user_DevA')
    expect(response.status).toBe(200)
    expect(await t.run((ctx) => ctx.db.get(a.userId))).toBeNull()
  })

  it('a webhook signed with the other instance endpoint secret is rejected (one secret per deployment)', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const otherSecret = `whsec_${Buffer.from('old-instance-endpoint-signing-key').toString('base64')}`
    const response = await webhookDelete(t, 'user_DevA', otherSecret)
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
    const a = await seedAthlete(t, 'user_DevA', 1)
    await t.mutation(applyIdentityMapping, { pairs: [pairA(a.userId)] })

    // The deployment holds the production instance's secret key. Clerk's
    // production API has no user_DevA, so it answers 404, which deleteMyAccount
    // reads as "already deleted".
    const fakeSecret = 'sk_test_identity_transition_fake'
    process.env.CLERK_SECRET_KEY = fakeSecret
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }))

    const result = await t
      .withIdentity({
        subject: 'user_DevA',
        issuer: DEV_ISSUER,
        email: 'shared@example.com',
        emailVerified: true,
      })
      .action(api.users.deleteMyAccount, {})

    // The athlete is told the account is gone...
    expect(result).toEqual({ deleted: true })
    // ...but only user_DevA was asked for, never the production account...
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = String(fetchMock.mock.calls[0][0])
    expect(url.endsWith('/users/user_DevA')).toBe(true)
    // ...and the purge by user_DevA found nothing: the remapped data is all still here.
    const after = await seenBy(t, 'user_ProdA')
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
