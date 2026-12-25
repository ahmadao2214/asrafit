/**
 * #303 rehearsal: what happens to an athlete's Convex data when their Clerk
 * user ID changes (dev instance -> production instance).
 *
 * In-memory fixtures only. Exercise the internal dry run and mutation, the
 * public account, program and History queries, and the signed webhook route.
 * No Clerk or deployment. All subjects and keys are synthetic.
 *
 * withIdentity can retain a previously authenticated identity across a
 * configuration change, as an already-open Convex socket can.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import { signSvixPayload } from '../clerkWebhook'
import { convexModules } from '../../jest/convexModules'
import authConfig from '../auth.config'
import fs from 'node:fs'
import path from 'node:path'
import type { Doc, Id, TableNames } from '../_generated/dataModel'
import { makeFunctionReference, type FunctionArgs } from 'convex/server'
import { ASSISTANT_ACCESS_VERSION } from '../../lib/assistantAccess'
import { GYM_SETUP } from '../../lib/trainingEquipment'

const modules = convexModules()

const DEV_ISSUER = 'https://dev-instance.clerk.test'
const PROD_ISSUER = 'https://prod-instance.clerk.test'
const SECRET = `whsec_${Buffer.from('identity-transition-test-signing-k').toString('base64')}`

const makeConvex = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof makeConvex>

let current: TestConvex | null = null

const { dryRunIdentityMapping, applyIdentityMapping } = internal.migrations
type Pair = FunctionArgs<typeof applyIdentityMapping>['pairs'][number]

async function applyDuringPause(
  t: TestConvex,
  args: FunctionArgs<typeof applyIdentityMapping>,
  incomingIssuer = PROD_ISSUER
) {
  process.env.IDENTITY_CUTOVER_PAUSED = '1'
  try {
    const result = await t.mutation(applyIdentityMapping, args)
    process.env.CLERK_JWT_ISSUER_DOMAIN = incomingIssuer
    return result
  } finally {
    process.env.IDENTITY_CUTOVER_PAUSED = '0'
  }
}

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
    return { userId, intakeResponseId, userProgramId, sessionId }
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

/** First Run can call createUser when saving a plan without a users row. */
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
  process.env.CLERK_JWT_ISSUER_DOMAIN = PROD_ISSUER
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
    await expect(applyDuringPause(t, { pairs })).rejects.toThrow('Unmatched users')
    await expect(
      applyDuringPause(t, {
        pairs,
        unmatchedUsers: [{ userId: a.userId, clerkId: 'user_DevA' }],
      })
    ).rejects.toThrow('Unmatched users')

    const args = { pairs, unmatchedUsers: [{ userId: b.userId, clerkId: 'user_DevB' }] }
    const summary = { ready: true, matched: 1, unmatched: 1 }
    expect(await t.query(dryRunIdentityMapping, args)).toEqual(summary)
    expect(await allUsers(t)).toEqual(before)
    expect(await applyDuringPause(t, args)).toEqual(summary)
    expect(await allUsers(t)).toEqual(
      before.map((user) => (user._id === a.userId ? { ...user, clerkId: 'user_ProdA' } : user))
    )
    expect((await seenBy(t, 'user_DevB', DEV_ISSUER)).historyIds).toEqual([])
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
    await applyDuringPause(t, argsB)
    const before = await allUsers(t)
    expect((await t.query(dryRunIdentityMapping, argsA)).ready).toBe(false)
    await expect(applyDuringPause(t, argsA)).rejects.toThrow('Unmatched users')
    expect(await allUsers(t)).toEqual(before)

    await applyDuringPause(t, {
      ...argsA,
      unmatchedUsers: [{ userId: b.userId, clerkId: 'user_ProdB' }],
    })
    const rollback = {
      ...argsA,
      pairs: [{ userId: a.userId, oldId: 'user_ProdA', newId: 'user_DevA' }],
    }
    expect((await t.query(dryRunIdentityMapping, rollback)).ready).toBe(false)
    await expect(applyDuringPause(t, rollback)).rejects.toThrow('Unmatched users')
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
    expect((await seenBy(t, 'user_ProdB')).historyIds).toEqual([b.sessionId])
  })

  it('two returning athletes keep separate History, plans and settings through cutover and rollback', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const pairs = [pairA(a.userId), pairB(b.userId)]
    const users = await allUsers(t)
    process.env.CLERK_JWT_ISSUER_DOMAIN = DEV_ISSUER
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
    expect(await applyDuringPause(t, { pairs })).toEqual(summary)
    expect(await seenBy(t, 'user_ProdA')).toEqual(beforeA)
    expect(await seenBy(t, 'user_ProdB')).toEqual(beforeB)
    expect(await signUpAs(t, 'user_ProdA')).toBe(a.userId)
    expect(await seenBy(t, 'user_ProdA')).toEqual(beforeA)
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
    expect(await applyDuringPause(t, rollback, DEV_ISSUER)).toEqual(summary)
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
    await applyDuringPause(t, { pairs })
    await expect(applyDuringPause(t, { pairs })).rejects.toThrow('Destination occupied')
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
  })

  it('refuses rollback if a mapped subject now belongs to a different row', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const b = await seedAthlete(t, 'user_DevB', 2)
    const pairs = [pairA(a.userId), pairB(b.userId)]
    await applyDuringPause(t, { pairs })
    await t.run(async (ctx) => {
      await ctx.db.patch(a.userId, { clerkId: 'user_ProdB' })
      await ctx.db.patch(b.userId, { clerkId: 'user_ProdA' })
    })
    const before = await allUsers(t)
    await expect(applyDuringPause(t, { pairs: reverse(pairs) })).rejects.toThrow('Source mismatch')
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
    await expect(applyDuringPause(t, { pairs })).rejects.toThrow('Destination occupied at pair 2')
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
      await expect(applyDuringPause(t, { pairs })).rejects.toThrow(reason)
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
    await expect(applyDuringPause(t, args)).rejects.toThrow('Ambiguous Clerk ID')
    expect(await allUsers(t)).toEqual(before)
  })
})

describe('identity transition: old clients and old webhooks', () => {
  it('requires an explicit pause for writes and blocks both issuers throughout the move', async () => {
    const t = setup()
    process.env.CLERK_JWT_ISSUER_DOMAIN = DEV_ISSUER
    process.env.CLERK_SECRET_KEY = 'sk_test_identity_transition_fake'
    process.env.MCP_RESOURCE_URL = 'https://fixture.example.com/mcp'
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }))
    const a = await seedAthlete(t, 'user_DevA', 1)
    const args = { pairs: [pairA(a.userId)] }
    const before = await allUsers(t)
    expect((await t.query(dryRunIdentityMapping, args)).ready).toBe(true)
    await expect(t.mutation(applyIdentityMapping, args)).rejects.toThrow('cutover pause')
    process.env.IDENTITY_CUTOVER_PAUSED = '0'
    await expect(t.mutation(applyIdentityMapping, args)).rejects.toThrow('cutover pause')

    process.env.IDENTITY_CUTOVER_PAUSED = '1'
    const old = t.withIdentity({ subject: 'user_DevA', issuer: DEV_ISSUER })
    expect((await seenBy(t, 'user_DevA', DEV_ISSUER)).historyIds).toEqual([])
    await expect(
      old.mutation(api.users.updateUser, { userId: a.userId, name: 'Blocked' })
    ).rejects.toThrow('Not authenticated')
    await expect(old.action(api.users.deleteMyAccount, {})).rejects.toThrow('Not authenticated')
    expect(fetchMock).not.toHaveBeenCalled()
    expect((await webhookDelete(t, 'user_DevA')).status).toBe(503)
    expect((await t.fetch('/mcp', { method: 'POST' })).status).toBe(503)
    expect(await allUsers(t)).toEqual(before)

    await t.mutation(applyIdentityMapping, args)
    await expect(signUpAs(t, 'user_DevA', DEV_ISSUER)).rejects.toThrow('Not authenticated')
    process.env.CLERK_JWT_ISSUER_DOMAIN = PROD_ISSUER
    expect((await seenBy(t, 'user_ProdA')).userId).toBeNull()
    await expect(signUpAs(t, 'user_Fresh')).rejects.toThrow('Not authenticated')
    process.env.IDENTITY_CUTOVER_PAUSED = '0'
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
    expect(await allUsers(t)).toHaveLength(1)
  })

  it('rejects stale signup and deletion on a retained session and keeps rollback available', async () => {
    const t = setup()
    process.env.CLERK_JWT_ISSUER_DOMAIN = DEV_ISSUER
    process.env.CLERK_SECRET_KEY = 'sk_test_identity_transition_fake'
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }))
    const a = await seedAthlete(t, 'user_DevA', 1)
    const pairs = [pairA(a.userId)]
    const before = await allUsers(t)
    const old = t.withIdentity({ subject: 'user_DevA', issuer: DEV_ISSUER })
    expect((await old.query(api.users.getCurrentUser, {}))?._id).toBe(a.userId)
    await applyDuringPause(t, { pairs })
    expect(await old.query(api.users.getCurrentUser, {})).toBeNull()
    await expect(
      old.mutation(api.users.createUser, {
        clerkId: 'user_DevA',
        email: 'shared@example.com',
        name: 'Athlete',
        role: 'client',
        termsAcceptance: { ageGroup: '18-35', termsVersion: 'test-terms' },
      })
    ).rejects.toThrow('Not authenticated')
    await expect(old.action(api.users.deleteMyAccount, {})).rejects.toThrow('Not authenticated')
    expect(fetchMock).not.toHaveBeenCalled()
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])

    const rollback = { pairs: reverse(pairs) }
    expect((await t.query(dryRunIdentityMapping, rollback)).ready).toBe(true)
    await expect(t.mutation(applyIdentityMapping, rollback)).rejects.toThrow('cutover pause')
    await applyDuringPause(t, rollback, DEV_ISSUER)
    await expect(signUpAs(t, 'user_ProdA')).rejects.toThrow('Not authenticated')
    expect(await allUsers(t)).toEqual(before)
    expect((await seenBy(t, 'user_DevA', DEV_ISSUER)).historyIds).toEqual([a.sessionId])
  })

  it('denies even a matching subject and verified tester email from an inactive issuer', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_ProdA', 1)
    process.env.INTERNAL_EMAILS = 'shared@example.com'
    const stale = t.withIdentity({
      subject: 'user_ProdA',
      issuer: DEV_ISSUER,
      email: 'shared@example.com',
      emailVerified: true,
    })
    const seen = await seenBy(t, 'user_ProdA', DEV_ISSUER)
    expect(seen).toMatchObject({ userId: null, programId: null, historyIds: [] })
    expect(await stale.query(api.feedback.getAccess, {})).toEqual({ isInternal: false })
    expect(await stale.query(api.workoutSessions.getHistory, {})).toEqual([])
    expect(await stale.query(api.userPrograms.getIntakeHistory, {})).toBeNull()
    expect(await stale.query(api.workoutCalendar.getFullProgramCalendar, {})).toBeNull()
    const session = await t.run((ctx) => ctx.db.get(a.sessionId))
    expect(
      await stale.query(api.programTemplates.getWorkoutWithScaling, {
        templateId: session!.templateId,
      })
    ).toBeNull()
    for (const mutation of [
      api.userPrograms.deleteProgram,
      api.onboarding.startOnboarding,
      api.scheduleOverrides.clearTodayFocus,
      api.userMaxes.deleteAllMaxes,
    ]) {
      await expect(stale.mutation(mutation, {})).rejects.toThrow('Not authenticated')
    }
    await expect(
      stale.mutation(api.users.updateUser, { userId: a.userId, name: 'Blocked' })
    ).rejects.toThrow('Not authenticated')
    expect((await seenBy(t, 'user_ProdA')).programId).toBe(a.userProgramId)
  })

  it('fails closed without a configured issuer', async () => {
    const t = setup()
    await seedAthlete(t, 'user_ProdA', 1)
    delete process.env.CLERK_JWT_ISSUER_DOMAIN
    expect((await seenBy(t, 'user_ProdA')).userId).toBeNull()
    await expect(signUpAs(t, 'user_Fresh')).rejects.toThrow('Not authenticated')
  })

  it('old-instance user.deleted after the mapping purges nothing (the row moved)', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    await applyDuringPause(t, { pairs: [pairA(a.userId)] })

    const response = await webhookDelete(t, 'user_DevA')
    expect(response.status).toBe(200)
    expect((await seenBy(t, 'user_ProdA')).historyIds).toEqual([a.sessionId])
  })

  it('UNSAFE: old-instance user.deleted for an unmigrated or rolled-back athlete purges their data', async () => {
    const t = setup()
    const a = await seedAthlete(t, 'user_DevA', 1)
    const pairs = [pairA(a.userId)]
    await applyDuringPause(t, { pairs })
    await applyDuringPause(t, { pairs: reverse(pairs) }, DEV_ISSUER) // rollback: the row is back on user_DevA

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

// ── Controlled verification (docs/PRODUCTION_AUTH_CUTOVER.md) ──────────────

const OTHER_SECRET = `whsec_${Buffer.from('old-instance-endpoint-signing-key').toString('base64')}`
const HELD = ['user_HeldA', 'user_HeldB']

type Pin = { issuer: string; subject: string; userId: string }
const verifyRecord = (pin: Pin) => JSON.stringify({ mode: 'verify', ...pin })

function setCutover(paused: string | undefined, access: string | undefined) {
  if (paused === undefined) delete process.env.IDENTITY_CUTOVER_PAUSED
  else process.env.IDENTITY_CUTOVER_PAUSED = paused
  if (access === undefined) delete process.env.IDENTITY_CUTOVER_ACCESS
  else process.env.IDENTITY_CUTOVER_ACCESS = access
}

/** Every row of every table: proves a denied call changed nothing anywhere. */
async function everyRow(t: TestConvex) {
  return await t.run(async (ctx) => {
    const tables = Object.keys(schema.tables) as TableNames[]
    const rows = await Promise.all(tables.map((table) => ctx.db.query(table).collect()))
    const scheduled = await ctx.db.system.query('_scheduled_functions').collect()
    return { ...Object.fromEntries(tables.map((table, i) => [table, rows[i]])), scheduled }
  })
}

const signIn = (t: TestConvex, subject: string, issuer: string) =>
  t.withIdentity({ subject, issuer, email: 'shared@example.com', emailVerified: true })
type Caller = Pick<TestConvex, 'query' | 'mutation' | 'action'>

/** A returning athlete with what the app's screens read: History, a paused session, a max, consent. */
async function seedReturning(t: TestConvex, clerkId: string, n: number) {
  const athlete = await seedAthlete(t, clerkId, n)
  return await t.run(async (ctx) => {
    const completed = (await ctx.db.get(athlete.sessionId))!
    const { _id, _creationTime, completedAt, totalDurationSeconds, ...session } = completed
    const pausedId = await ctx.db.insert('gpp_workout_sessions', {
      ...session,
      status: 'in_progress',
      pausedAt: session.startedAt,
      // Started by today's app: it has its own rows, so they can be changed
      rows: session.exercises.map(({ exerciseId }, orderIndex) => ({
        sourceId: exerciseId,
        exerciseId,
        section: 'main' as const,
        orderIndex,
        sets: 2,
        reps: '10',
        restSeconds: 60,
        hasOneRepMax: false,
        isBodyweight: false,
      })),
      scalingSnapshot: {
        categoryId: 2,
        phase: 'GPP',
        ageGroup: '18-35',
        yearsOfExperience: 2,
        prescriptions: [],
      },
    })
    const lift =
      (await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'back_squat'))
        .first()) ??
      (await ctx.db.get(
        await ctx.db.insert('exercises', { name: 'Back Squat', slug: 'back_squat', tags: [] })
      ))!
    const maxId = await ctx.db.insert('user_maxes', {
      userId: athlete.userId,
      exerciseId: lift._id,
      oneRepMax: 200 + n,
      source: 'user_input',
      recordedAt: 1,
    })
    // A max on the workout's own lift too, so its dose shows the athlete's weight
    const [{ exerciseId: squatId }] = completed.exercises
    await ctx.db.patch(squatId, { equipment: ['barbell'] })
    await ctx.db.insert('user_maxes', {
      userId: athlete.userId,
      exerciseId: squatId,
      oneRepMax: 100 + n,
      source: 'user_input',
      recordedAt: 1,
    })
    await ctx.db.insert('user_schedule_overrides', {
      userId: athlete.userId,
      userProgramId: athlete.userProgramId,
      slotOverrides: [],
      createdAt: 1,
      updatedAt: 1,
    })
    await ctx.db.patch(athlete.userId, {
      assistantAccess: { version: ASSISTANT_ACCESS_VERSION, allowedAt: 1 },
    })
    const program = (await ctx.db.get(athlete.userProgramId))!
    const { sportId } = (await ctx.db.get(program.intakeResponseId))!
    return {
      ...athlete,
      pausedId,
      maxId,
      sportId,
      exerciseId: lift._id,
      templateId: completed.templateId,
      exercises: completed.exercises,
    }
  })
}
type Returning = Awaited<ReturnType<typeof seedReturning>>

/**
 * The queries the candidate's screens run from sign-in through Today, Program
 * (and the workout it opens), History (and its review), Profile and Settings,
 * and the rehearsal's plan check. Only these admit the verifier.
 */
const CONTINUITY_READS: Record<string, (a: Returning) => Record<string, unknown>> = {
  'users:getCurrentUser': () => ({}),
  'assistantAccess:status': () => ({}),
  // The plan row itself. No screen reads it; the cutover rehearsal checks its ID.
  'userPrograms:getCurrentUserProgram': () => ({}),
  'userPrograms:getCurrentProgramState': () => ({}),
  // Deprecated alias of the query above
  'userPrograms:getWorkoutLookupParams': () => ({}),
  'userPrograms:getReassessmentStatus': () => ({}),
  'userPrograms:getUnlockedPhases': () => ({}),
  'userPrograms:getIntakeHistory': () => ({}),
  'userPrograms:getProgressSummary': () => ({}),
  'userMaxes:getCoreLiftExercises': () => ({}),
  'workoutCalendar:getFullProgramCalendar': () => ({}),
  'scheduleOverrides:getTodayWorkout': () => ({}),
  'programTemplates:getWorkoutWithScaling': (a) => ({ templateId: a.templateId }),
  'workoutDrafts:forWorkout': (a) => ({ templateId: a.templateId }),
  'workoutDrafts:howTo': (a) => ({
    templateId: a.templateId,
    place: GYM_SETUP,
    slug: 'back_squat',
  }),
  'sessionEdits:forSession': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:getCurrentSession': () => ({}),
  'gppWorkoutSessions:getSessionForTemplate': (a) => ({ templateId: a.templateId }),
  'gppWorkoutSessions:getById': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:getHistory': () => ({}),
  'gppWorkoutSessions:getHistoryOutline': () => ({}),
  // One block of History
  'gppWorkoutSessions:getHistoryRange': () => ({
    from: Date.now() - 86_400_000,
    to: Date.now() + 1,
  }),
  'gppWorkoutSessions:getCompletedSessionReview': (a) => ({ sessionId: a.sessionId }),
  'gppWorkoutSessions:getLastCompletedSessionForTemplate': (a) => ({ templateId: a.templateId }),
}

/** Account queries the verified journey doesn't need. The verifier reads them as signed out. */
const OPEN_ONLY_READS: Record<string, (a: Returning) => Record<string, unknown>> = {
  'feedback:getAccess': () => ({}),
  'feedback:getPromptEligibility': () => ({}),
  'onboarding:getOnboardingState': () => ({}),
  'onboarding:shouldShowOnboarding': () => ({}),
  'onboarding:getOnboardingData': () => ({}),
  'trainingDaysChange:getTrainingDays': () => ({}),
  'trainingDaysChange:previewTrainingDays': () => ({ days: [1, 3, 5] }),
  'userMaxes:getUserMaxes': () => ({}),
  'userMaxes:getMaxForExercise': (a) => ({ exerciseId: a.exerciseId }),
  'userMaxes:getMaxForExerciseBySlug': () => ({ exerciseSlug: 'back_squat' }),
  'userMaxes:getMaxesForExercises': (a) => ({ exerciseIds: [a.exerciseId] }),
  'workoutCalendar:getProgramCalendarMeta': () => ({}),
  'scheduleOverrides:getScheduleOverride': () => ({}),
  'scheduleOverrides:getWeekSchedule': () => ({ phase: 'GPP', week: 1 }),
  'scheduleOverrides:getPhaseOverviewWithOverrides': () => ({ phase: 'GPP' }),
  'programTemplates:getWorkoutWithIntensity': (a) => ({
    templateId: a.templateId,
    intensity: 'Moderate',
  }),
  'workoutSessions:getHistory': () => ({}),
  'workoutFinish:getBeforeFinish': (a) => ({ sessionId: a.pausedId }),
}

/** Signed-out catalog content. No account data, so no identity check in any mode. */
const PUBLIC_CATALOG = [
  ...['list', 'getById', 'getBySlug', 'getByIds', 'getByTag', 'getByTags', 'getAllTags'].map(
    (name) => `exercises:${name}`
  ),
  ...[
    'list',
    'getById',
    'getByName',
    'getByCategory',
    'getCategories',
    'getCategoryById',
    'getSportsGroupedByCategory',
  ].map((name) => `sports:${name}`),
  ...[
    'getWorkout',
    'getById',
    'getByIdWithExercises',
    'getWeekOverview',
    'getPhaseOverview',
    'exists',
    'seedStatus',
    'getCount',
  ].map((name) => `programTemplates:${name}`),
]

const FEEDBACK_CONTEXT = { platform: 'ios', appVersion: '1.0.0', screenRoute: '/today' }
const TERMS = { ageGroup: '18-35', termsVersion: 'new-terms' }

/** Every public mutation and action, with arguments that pass its validator. */
const WRITES: Record<string, (a: Returning) => Record<string, unknown>> = {
  'users:createUser': () => ({
    clerkId: 'user_ProdA1',
    email: 'shared@example.com',
    name: 'Athlete',
    role: 'client',
    termsAcceptance: TERMS,
  }),
  'users:recordTermsAcceptance': () => ({ termsAcceptance: TERMS }),
  'users:updateUser': (a) => ({ userId: a.userId, name: 'Changed' }),
  'users:setName': (a) => ({ expectedUserId: a.userId, name: 'Changed' }),
  'users:setGender': () => ({ gender: 'female' }),
  'users:setHistoryLifts': (a) => ({
    exerciseIds: [a.exerciseId],
    expectedClerkId: 'user_ProdA1',
  }),
  'streak:answerAway': () => ({
    away: true,
    about: '2026-11-01',
    today: '2026-11-16',
    timezoneOffsetMinutes: 0,
    expectedClerkId: 'user_ProdA1',
  }),
  'streak:setHold': () => ({
    held: true,
    today: '2026-11-16',
    timezoneOffsetMinutes: 0,
    expectedClerkId: 'user_ProdA1',
  }),
  'users:updateTelemetryPreferences': () => ({ analyticsOptOut: false }),
  'users:deleteMyAccount': () => ({}),
  'assistantAccess:allow': () => ({ version: ASSISTANT_ACCESS_VERSION }),
  'assistantAccess:revoke': () => ({}),
  'feedback:submitRating': () => ({
    stars: 5,
    trigger: 'profile_manual',
    context: FEEDBACK_CONTEXT,
  }),
  'feedback:dismissRatingPrompt': () => ({}),
  'feedback:recordStoreReviewRequested': () => ({}),
  'feedback:submitBugReport': () => ({
    title: 'Title',
    details: 'Details',
    severity: 'minor',
    source: 'profile',
    context: FEEDBACK_CONTEXT,
  }),
  'feedback:submitFeatureRequest': () => ({
    category: 'other',
    title: 'Title',
    details: 'Details',
    context: FEEDBACK_CONTEXT,
  }),
  'gppWorkoutSessions:startSession': (a) => ({ templateId: a.templateId }),
  'gppWorkoutSessions:updateProgress': (a) => ({ sessionId: a.pausedId, exercises: a.exercises }),
  'gppWorkoutSessions:markWorkoutStarted': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:completeSession': (a) => ({
    sessionId: a.pausedId,
    exercises: a.exercises,
  }),
  'gppWorkoutSessions:pauseSession': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:resumeSession': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:touchSession': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:pauseAbandonedSession': (a) => ({ sessionId: a.pausedId }),
  'gppWorkoutSessions:abandonSession': (a) => ({ sessionId: a.pausedId }),
  'onboarding:claimAppTour': () => ({}),
  'onboarding:finishAppTour': () => ({ outcome: 'done' }),
  'onboarding:startOnboarding': () => ({}),
  'onboarding:advanceOnboarding': () => ({ screenIndex: 1 }),
  'onboarding:skipOnboarding': () => ({}),
  'onboarding:completeOnboarding': () => ({}),
  'onboarding:resetOnboardingForRevisit': () => ({}),
  'scheduleOverrides:setTodayFocus': (a) => ({ templateId: a.templateId }),
  'scheduleOverrides:clearTodayFocus': () => ({}),
  'sessionEdits:save': (a) => ({
    sessionId: a.pausedId,
    rowsVersion: 0,
    hand: { rows: {}, added: [], never: [] },
  }),
  'workoutDrafts:save': (a) => ({
    templateId: a.templateId,
    slot: { phase: 'GPP', week: 1, day: 1 },
    draft: {
      place: { mode: 'gym', gear: [] },
      time: { is: 'plan' },
      hand: { rows: {}, added: [], never: [] },
      order: null,
    },
    planKey: 'x',
    baseVersion: 0,
    device: 'phone',
  }),
  'trainingDaysChange:saveTrainingDays': () => ({ days: [1, 3, 5], fingerprint: 'x' }),
  'workoutCalendar:moveWorkoutToDate': () => ({
    sourcePhase: 'GPP',
    sourceWeek: 1,
    sourceDay: 1,
    targetDateISO: '2030-01-01',
  }),
  'userMaxes:setMax': (a) => ({
    exerciseId: a.exerciseId,
    oneRepMax: 300,
    source: 'user_input',
  }),
  'userMaxes:setMaxBySlug': () => ({
    exerciseSlug: 'back_squat',
    oneRepMax: 300,
    source: 'user_input',
  }),
  'userMaxes:calculateAndSaveMax': (a) => ({ exerciseId: a.exerciseId, weight: 200, reps: 5 }),
  'userMaxes:setMultipleMaxes': () => ({
    maxes: [{ exerciseSlug: 'back_squat', oneRepMax: 300 }],
  }),
  'userMaxes:deleteMax': (a) => ({ maxId: a.maxId }),
  'userMaxes:deleteAllMaxes': () => ({}),
  'userPrograms:setEquipmentSetup': () => ({ equipmentSetup: { mode: 'home', gear: [] } }),
  'userPrograms:setHomeWeights': () => ({
    homeWeights: { dumbbell: { fixed: [{ lb: 25, count: 2 }] } },
  }),
  'userPrograms:saveStrengthTrainingExperience': (a) => ({
    intakeResponseId: a.intakeResponseId,
    strengthTrainingExperience: '1-2',
  }),
  'userPrograms:completeIntake': (a) => ({
    sportId: a.sportId,
    yearsOfExperience: 2,
    preferredTrainingDaysPerWeek: 3,
    ageGroup: '18-35',
  }),
  'userPrograms:changeExperience': (a) => ({ experience: '3+', expectedUserId: a.userId }),
  'userPrograms:changePosition': (a) => ({ position: null, expectedUserId: a.userId }),
  'userPrograms:advanceToNextDay': (a) => ({ programId: a.userProgramId }),
  'userPrograms:deleteProgram': () => ({}),
  'userPrograms:completeReassessment': () => ({
    phaseDifficulty: 'just_right',
    maxesUpdated: false,
  }),
}

/** The public functions convex/ registers, as `module:name`. */
async function publicFunctions() {
  const found = { queries: [] as string[], writes: [] as string[] }
  for (const [file, load] of Object.entries(modules)) {
    if (file.includes('__tests__') || file.includes('_generated')) continue
    for (const [name, fn] of Object.entries(await load())) {
      const registered = fn as { isPublic?: boolean; isQuery?: boolean } | undefined
      if (!registered?.isPublic) continue
      const id = `${file.replace(/^convex\//, '').replace(/\.ts$/, '')}:${name}`
      found[registered.isQuery ? 'queries' : 'writes'].push(id)
    }
  }
  return found
}

const read = (as: Caller, name: string, args: Record<string, unknown>): Promise<unknown> =>
  as.query(makeFunctionReference<'query'>(name), args)

const write = (as: Caller, name: string, args: Record<string, unknown>): Promise<unknown> =>
  name === 'users:deleteMyAccount'
    ? as.action(makeFunctionReference<'action'>(name), args)
    : as.mutation(makeFunctionReference<'mutation'>(name), args)

async function readAll(as: Caller, a: Returning, reads = CONTINUITY_READS) {
  const seen: Record<string, unknown> = {}
  for (const [name, args] of Object.entries(reads)) seen[name] = await read(as, name, args(a))
  return seen
}

/** Asserts a caller gets only the signed-out answer from every account query. */
async function expectNoReads(t: TestConvex, as: Caller, a: Returning) {
  const reads = { ...CONTINUITY_READS, ...OPEN_ONLY_READS }
  expect(await readAll(as, a, reads)).toEqual(await readAll(t, a, reads))
}

/** Asserts every public write refuses a caller before touching a row or the network. */
async function expectNoWrites(t: TestConvex, as: Caller, a: Returning) {
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
  fetchSpy.mockClear()
  const before = await everyRow(t)
  for (const [name, args] of Object.entries(WRITES)) {
    const result = await write(as, name, args(a)).then(
      () => 'allowed',
      (error: Error) => error.message
    )
    expect(`${name}: ${result}`).toBe(`${name}: Not authenticated`)
  }
  expect(fetchSpy).not.toHaveBeenCalled()
  expect(await everyRow(t)).toEqual(before)
}

/** One mapped athlete on the production issuer, with the deletion settings live. */
async function verifying() {
  const t = setup()
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }))
  process.env.CLERK_SECRET_KEY = 'sk_test_identity_transition_fake'
  process.env.INTERNAL_EMAILS = 'shared@example.com'
  const a = await seedReturning(t, 'user_ProdA1', 1)
  const pin = { issuer: PROD_ISSUER, subject: 'user_ProdA1', userId: a.userId as string }
  setCutover('0', verifyRecord(pin))
  return { t, a, pin, verifier: signIn(t, pin.subject, PROD_ISSUER) }
}

describe('controlled verification: 18-pair cutover and rollback', () => {
  it('shows the verifier the original account each way and nobody else anything', async () => {
    const t = setup()
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }))
    process.env.CLERK_SECRET_KEY = 'sk_test_identity_transition_fake'
    process.env.CLERK_JWT_ISSUER_DOMAIN = DEV_ISSUER
    const athletes: Returning[] = []
    for (let n = 1; n <= 18; n++) athletes.push(await seedReturning(t, `user_DevA${n}`, n))
    const held: Returning[] = []
    for (const [i, id] of HELD.entries()) held.push(await seedReturning(t, id, 19 + i))
    const pairs = athletes.map(({ userId }, i) => ({
      userId,
      oldId: `user_DevA${i + 1}`,
      newId: `user_ProdA${i + 1}`,
    }))
    const unmatchedUsers = held.map(({ userId }, i) => ({ userId, clerkId: HELD[i] }))
    const [a] = athletes
    const original = await everyRow(t)

    // What the athlete saw before the cutover. Only the Clerk ID may differ after.
    const account = async (as: Caller) => {
      const seen = await readAll(as, a)
      const { clerkId, ...user } = seen['users:getCurrentUser'] as Doc<'users'>
      return { clerkId, seen: { ...seen, 'users:getCurrentUser': user } }
    }
    const before = await account(signIn(t, 'user_DevA1', DEV_ISSUER))
    expect(before.clerkId).toBe('user_DevA1')
    expect(before.seen).toMatchObject({
      'users:getCurrentUser': { _id: a.userId, analyticsOptOut: true, termsVersion: 'test-terms' },
      'assistantAccess:status': { granted: true },
      'userPrograms:getCurrentUserProgram': { _id: a.userProgramId, userId: a.userId },
      'userPrograms:getCurrentProgramState': { programId: a.userProgramId, week: 2 },
      'gppWorkoutSessions:getCurrentSession': { _id: a.pausedId },
      'gppWorkoutSessions:getCompletedSessionReview': { _id: a.sessionId },
    })
    const history = before.seen['gppWorkoutSessions:getHistory'] as { _id: string }[]
    expect(history.map((s) => s._id).sort()).toEqual([a.sessionId, a.pausedId].sort())

    const directions = [
      { pairs, from: DEV_ISSUER, to: PROD_ISSUER, next: reverse(pairs) },
      { pairs: reverse(pairs), from: PROD_ISSUER, to: DEV_ISSUER, next: pairs },
    ]
    for (const { pairs: mapping, from, to, next } of directions) {
      const retained = signIn(t, mapping[0].oldId, from)

      // Maintenance, then the reviewed mapping, then the issuer
      setCutover('1', 'closed')
      const summary = { ready: true, matched: 18, unmatched: 2 }
      const args = { pairs: mapping, unmatchedUsers }
      expect(await t.query(dryRunIdentityMapping, args)).toEqual(summary)
      expect(await t.mutation(applyIdentityMapping, args)).toEqual(summary)
      process.env.CLERK_JWT_ISSUER_DOMAIN = to
      const mapped = await everyRow(t)

      // The record is staged while maintenance still denies everyone
      const subject = mapping[0].newId
      const verifier = signIn(t, subject, to)
      setCutover('1', verifyRecord({ issuer: to, subject, userId: a.userId }))
      await expectNoReads(t, verifier, a)
      setCutover('0', process.env.IDENTITY_CUTOVER_ACCESS)

      const after = await account(verifier)
      expect(after.clerkId).toBe(subject)
      expect(after.seen).toEqual({
        ...before.seen,
        // Assistant access is offered only once the cutover is open to everyone
        'assistantAccess:status': { eligible: false, granted: true },
      })
      await expectNoWrites(t, verifier, a)

      // The other 17, held subjects, a fresh sign-up and the session from before the switch
      for (const [i, { newId }] of mapping.slice(1).entries())
        await expectNoReads(t, signIn(t, newId, to), athletes[i + 1])
      for (const [i, id] of HELD.entries()) {
        await expectNoReads(t, signIn(t, id, to), held[i])
        await expectNoWrites(t, signIn(t, id, to), held[i])
      }
      await expectNoReads(t, signIn(t, 'user_Fresh', to), a)
      await expect(signUpAs(t, 'user_Fresh', to)).rejects.toThrow('Not authenticated')
      await expectNoReads(t, retained, a)
      await expectNoWrites(t, retained, a)

      // Verification wrote nothing, so the way back is still ready
      expect(await everyRow(t)).toEqual(mapped)
      expect(await t.query(dryRunIdentityMapping, { pairs: next, unmatchedUsers })).toEqual(summary)
      await expect(
        t.mutation(applyIdentityMapping, { pairs: next, unmatchedUsers })
      ).rejects.toThrow('cutover pause')
    }
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(await everyRow(t)).toEqual(original)
  })
})

describe('controlled verification: who is admitted', () => {
  it('classifies every public function, so a new one needs a decision', async () => {
    const { queries, writes } = await publicFunctions()
    expect(writes.sort()).toEqual(Object.keys(WRITES).sort())
    expect(queries.sort()).toEqual(
      [...Object.keys(CONTINUITY_READS), ...Object.keys(OPEN_ONLY_READS), ...PUBLIC_CATALOG].sort()
    )
  })

  it('gives the verifier the continuity reads only, with the catalog as signed out', async () => {
    const { t, a, pin, verifier } = await verifying()
    const other = await seedReturning(t, 'user_ProdB', 2)
    const signedOut = await readAll(t, a, { ...CONTINUITY_READS, ...OPEN_ONLY_READS })
    const admitted = await readAll(verifier, a)
    for (const name of Object.keys(CONTINUITY_READS)) {
      expect({ name, data: admitted[name] }).not.toEqual({ name, data: signedOut[name] })
    }
    for (const [name, args] of Object.entries(OPEN_ONLY_READS)) {
      expect({ name, data: await read(verifier, name, args(a)) }).toEqual({
        name,
        data: signedOut[name],
      })
    }
    expect(await verifier.query(api.sports.list, {})).toEqual(await t.query(api.sports.list, {}))

    // The original plan row, by ID, for the verifier and nobody else
    const plan = api.userPrograms.getCurrentUserProgram
    expect((await verifier.query(plan, {}))?._id).toBe(a.userProgramId)
    expect(await signIn(t, 'user_ProdB', PROD_ISSUER).query(plan, {})).toBeNull()
    expect(await signIn(t, pin.subject, DEV_ISSUER).query(plan, {})).toBeNull()

    // Ownership still holds for the verifier
    const sessions = api.gppWorkoutSessions
    expect(await verifier.query(sessions.getById, { sessionId: other.pausedId })).toBeNull()
    expect(
      await verifier.query(sessions.getCompletedSessionReview, { sessionId: other.sessionId })
    ).toBeNull()
    expect(await verifier.query(api.users.getCurrentUser, { clerkId: 'user_ProdB' })).toBeNull()

    // Control: the same caller does reach the withheld queries once traffic is open
    setCutover('0', 'open')
    for (const [name, args] of Object.entries(OPEN_ONLY_READS)) {
      const open = { name, data: await read(verifier, name, args(a)) }
      expect(open).not.toEqual({ name, data: signedOut[name] })
    }
    expect((await verifier.query(api.users.getCurrentUser, {}))?._id).toBe(pin.userId as never)
  })

  it('refuses every write for every caller, and reaches them again once open', async () => {
    const { t, a, pin, verifier } = await verifying()
    const callers: Caller[] = [
      verifier,
      signIn(t, pin.subject, DEV_ISSUER),
      signIn(t, 'user_Fresh', PROD_ISSUER),
      signIn(t, HELD[0], PROD_ISSUER),
      t,
    ]
    for (const as of callers) await expectNoWrites(t, as, a)

    // Control: the arguments are good enough to get past authentication
    setCutover('0', 'open')
    const reached: string[] = []
    for (const [name, args] of Object.entries(WRITES)) {
      if (name === 'users:deleteMyAccount') continue
      const error = await write(verifier, name, args(a)).then(
        () => '',
        (e: Error) => e.message
      )
      if (!/Not authenticated|Validator/i.test(error)) reached.push(name)
    }
    expect([...reached, 'users:deleteMyAccount'].sort()).toEqual(Object.keys(WRITES).sort())
  })

  it('refuses a lookalike: wrong issuer, same email, fresh, held or signed out', async () => {
    const { t, a, pin } = await verifying()
    await seedReturning(t, HELD[0], 2)
    await seedReturning(t, 'user_ProdB', 3)
    const tester = t.withIdentity({
      subject: 'user_ProdB',
      issuer: PROD_ISSUER,
      email: 'athlete1@example.com',
      emailVerified: true,
    })
    process.env.INTERNAL_EMAILS = 'athlete1@example.com,shared@example.com'
    for (const as of [
      signIn(t, pin.subject, DEV_ISSUER),
      tester,
      signIn(t, 'user_Fresh', PROD_ISSUER),
      signIn(t, HELD[0], PROD_ISSUER),
    ]) {
      await expectNoReads(t, as, a)
    }
    expect((await allUsers(t)).length).toBe(3)
  })

  it('refuses the verifier when the pinned row is missing, moved, duplicated or not the original', async () => {
    const { t, a, pin, verifier } = await verifying()
    const b = await seedReturning(t, 'user_ProdB', 2)
    const admitted = async () => (await verifier.query(api.users.getCurrentUser, {}))?._id ?? null
    const refused = async () => {
      await expectNoReads(t, verifier, a)
      await expectNoWrites(t, verifier, a)
    }
    expect(await admitted()).toBe(a.userId)

    setCutover('0', verifyRecord({ ...pin, userId: b.userId }))
    await refused()
    setCutover('0', verifyRecord({ ...pin, subject: 'user_ProdB' }))
    await refused()
    setCutover('0', verifyRecord(pin))

    const setClerkId = (userId: Id<'users'>, clerkId: string) =>
      t.run((ctx) => ctx.db.patch(userId, { clerkId }))
    await setClerkId(b.userId, pin.subject) // duplicate
    await refused()
    await setClerkId(a.userId, 'user_Moved') // the subject is now on another row
    await refused()
    await setClerkId(b.userId, 'user_ProdB') // no row at all: no new account either
    await refused()
    await setClerkId(a.userId, pin.subject)
    expect(await admitted()).toBe(a.userId)
  })
})

describe('controlled verification: settings', () => {
  it('denies a valid verifier and an open deployment during maintenance', async () => {
    const { t, a, pin, verifier } = await verifying()
    expect((await verifier.query(api.users.getCurrentUser, {}))?._id).toBe(a.userId)
    for (const access of [verifyRecord(pin), 'open']) {
      setCutover('1', access)
      await expectNoReads(t, verifier, a)
      await expectNoWrites(t, verifier, a)
    }
  })

  it('stays closed for a missing, empty or malformed setting', async () => {
    const { t, a, pin, verifier } = await verifying()
    const valid = verifyRecord(pin)
    const { issuer, subject, userId } = pin
    const cases: [string | undefined, string | undefined][] = [
      ...[undefined, '', ' 0', '00', 'false', 'true', 'open'].flatMap((paused) =>
        ['open', valid].map((access): [string | undefined, string] => [paused, access])
      ),
      ...[
        undefined,
        '',
        'closed',
        'OPEN',
        ' open',
        '"open"',
        'verify',
        '{',
        'null',
        '[]',
        `[${valid}]`,
        '{"mode":"open"}',
        `{"subject":"user_Other",${valid.slice(1)}`,
        `{"user\\u0049d":null,${valid.slice(1)}`,
        JSON.stringify({ issuer, subject, userId }),
        JSON.stringify({ mode: 'open', ...pin }),
        JSON.stringify({ mode: 'verify', issuer, subject }),
        JSON.stringify({ mode: 'verify', issuer, userId }),
        JSON.stringify({ mode: 'verify', subject, userId }),
        verifyRecord({ ...pin, subject: '' }),
        verifyRecord({ ...pin, userId: '' }),
        verifyRecord({ ...pin, issuer: DEV_ISSUER }),
        verifyRecord({ ...pin, issuer: `${PROD_ISSUER}/` }),
        JSON.stringify({ mode: 'verify', ...pin, subject: [subject] }),
        JSON.stringify({ mode: 'verify', ...pin, email: 'shared@example.com' }),
      ].map((access): [string, string | undefined] => ['0', access]),
    ]
    for (const [paused, access] of cases) {
      setCutover(paused, access)
      const user = await verifier.query(api.users.getCurrentUser, {})
      expect({ paused, access, user }).toEqual({ paused, access, user: null })
      await expect(
        verifier.mutation(api.users.updateUser, { userId: a.userId, name: 'Changed' })
      ).rejects.toThrow('Not authenticated')
      await expect(signUpAs(t, 'user_Fresh')).rejects.toThrow('Not authenticated')
      expect((await webhookDelete(t, subject)).status).toBe(503)
      // Nothing but the exact pause value unlocks the mapping
      await expect(t.mutation(applyIdentityMapping, { pairs: [pairA(a.userId)] })).rejects.toThrow(
        'cutover pause'
      )
    }
    for (const malformed of [
      '   ',
      'not-a-url',
      'http://clerk.example.com',
      PROD_ISSUER + '/path',
    ]) {
      process.env.CLERK_JWT_ISSUER_DOMAIN = malformed
      setCutover('0', 'open')
      expect((await webhookDelete(t, subject)).status).toBe(503)
    }
    // No issuer, no access, in either mode
    delete process.env.CLERK_JWT_ISSUER_DOMAIN
    for (const access of ['open', valid]) {
      setCutover('0', access)
      await expectNoReads(t, verifier, a)
      expect((await webhookDelete(t, subject)).status).toBe(503)
    }
  })
})

describe('controlled verification: MCP and webhooks', () => {
  const DISCOVERY = [
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server',
  ]

  it('holds both off in every mode but open, before any token or signature check', async () => {
    const { t, pin } = await verifying()
    process.env.MCP_RESOURCE_URL = 'https://fixture.example.com/mcp'
    const fetchSpy = jest.spyOn(globalThis, 'fetch')
    const post = (headers: Record<string, string> = {}) =>
      t.fetch('/mcp', { method: 'POST', headers })
    const unsigned = () =>
      t.fetch('/clerk-webhook', {
        method: 'POST',
        body: JSON.stringify({ type: 'user.deleted', data: { id: pin.subject } }),
      })
    const before = await everyRow(t)

    const modes: [string | undefined, string | undefined][] = [
      ['1', 'open'],
      ['1', verifyRecord(pin)],
      ['0', 'closed'],
      ['0', undefined],
      [undefined, 'open'],
      ['0', verifyRecord(pin)],
    ]
    for (const [paused, access] of modes) {
      setCutover(paused, access)
      const statuses = {
        mcp: (await post()).status,
        mcpOpaqueToken: (await post({ Authorization: 'Bearer oat_fixture' })).status,
        mcpSignedToken: (await post({ Authorization: 'Bearer a.b.c' })).status,
        // Each fixture instance signs with its own secret; only one is configured
        currentIssuerWebhook: (await webhookDelete(t, pin.subject)).status,
        otherIssuerWebhook: (await webhookDelete(t, pin.subject, OTHER_SECRET)).status,
        unsignedWebhook: (await unsigned()).status,
      }
      expect({ paused, access, ...statuses }).toEqual({
        paused,
        access,
        mcp: 503,
        mcpOpaqueToken: 503,
        mcpSignedToken: 503,
        currentIssuerWebhook: 503,
        otherIssuerWebhook: 503,
        unsignedWebhook: 503,
      })
      for (const path of DISCOVERY) {
        const { status } = await t.fetch(path, { method: 'GET' })
        expect({ path, access, status }).toEqual({ path, access, status: 404 })
      }
    }
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(await everyRow(t)).toEqual(before)

    // Control: open reaches the token and signature checks
    setCutover('0', 'open')
    expect((await post()).status).toBe(401)
    for (const path of DISCOVERY.slice(0, 2))
      expect((await t.fetch(path, { method: 'GET' })).status).toBe(200)
    expect((await unsigned()).status).toBe(401)
    expect((await webhookDelete(t, pin.subject, OTHER_SECRET)).status).toBe(401)
    expect(await everyRow(t)).toEqual(before)
    expect((await webhookDelete(t, pin.subject)).status).toBe(200)
    expect(await usersWithClerkId(t, pin.subject)).toEqual([])
  })
})

describe('identity transition: provider configuration', () => {
  it('convex/auth.config.ts trusts exactly one Clerk issuer', () => {
    expect(authConfig.providers).toHaveLength(1)
    expect(authConfig.providers[0].applicationID).toBe('convex')
    const source = fs.readFileSync(path.join(__dirname, '..', 'auth.config.ts'), 'utf8')
    // One issuer variable: no second, transition or fallback issuer.
    expect([...new Set(source.match(/process\.env\.[A-Z_]+/g))]).toEqual([
      'process.env.CLERK_JWT_ISSUER_DOMAIN',
    ])
  })
})
