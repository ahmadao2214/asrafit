import { api, internal } from '../_generated/api'
import { TOOL_NAMES } from '../chatHandsVersion'
import {
  ASSISTANT_ACCESS_VERSION,
  assistantAccessAllowed,
  assistantAgeEligible,
} from '../../lib/assistantAccess'
import { fixture } from '../../jest/chatHandsFixture'

const version = ASSISTANT_ACCESS_VERSION

async function unanswered() {
  const f = await fixture()
  const saved = () =>
    f.t.run(async (ctx) => (await ctx.db.query('users').first())?.assistantAccess ?? null)
  await f.t.run(async (ctx) => {
    const user = (await ctx.db.query('users').first())!
    await ctx.db.patch(user._id, { assistantAccess: undefined })
  })
  return { ...f, saved }
}

type Age = '14-17' | '18-35' | '36+' | undefined
type Fixture = Awaited<ReturnType<typeof fixture>>

const setAges = ({ t }: Pick<Fixture, 't'>, program: Age, intake: Age) =>
  t.run(async (ctx) => {
    const row = (await ctx.db.query('user_programs').first())!
    await ctx.db.patch(row._id, { ageGroup: program })
    await ctx.db.patch(row.intakeResponseId, { ageGroup: intake })
  })

const savedEnv = { ...process.env }
beforeEach(() => {
  process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://issuer.example.com'
})
afterEach(() => {
  process.env = { ...savedEnv }
})

describe('assistant access', () => {
  it('does not offer or grant access over a sign-in that is not HTTPS, while the app still works', async () => {
    const issuer = 'http://127.0.0.1:3210'
    process.env.CLERK_JWT_ISSUER_DOMAIN = issuer
    const { t, saved } = await unanswered()
    const asAthlete = t.withIdentity({ subject: 'clerk_athlete', issuer })
    expect(await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})).not.toBeNull()
    expect(await asAthlete.query(api.assistantAccess.status, {})).toEqual({
      eligible: false,
      granted: false,
    })
    await expect(asAthlete.mutation(api.assistantAccess.allow, { version })).rejects.toThrow(
      /assistant_adults_only/
    )
    expect(await saved()).toBeNull()
  })

  it('counts only a current yes that was not taken back', () => {
    expect(assistantAccessAllowed(undefined)).toBe(false)
    expect(assistantAccessAllowed({ version: 'old', allowedAt: 1 })).toBe(false)
    expect(assistantAccessAllowed({ version, allowedAt: 1, revokedAt: 2 })).toBe(false)
    expect(assistantAccessAllowed({ version, allowedAt: 1 })).toBe(true)
  })

  it('needs a new disclosure version when the tools change', () => {
    // A new or renamed tool may share something the athlete never agreed to.
    // Check ASSISTANT_DISCLOSURE, bump the version, then update both here.
    expect({ version, tools: [...TOOL_NAMES] }).toEqual({
      version: '2026-12-16.3',
      tools: [
        'read_program',
        'read_today',
        'read_day',
        'preview_reorder',
        'commit_reorder',
        'preview_swap',
        'commit_swap',
      ],
    })
  })

  it('saves the yes, keeps its time on a repeat, and keeps only the latest answer', async () => {
    const { asAthlete, saved } = await unanswered()
    await asAthlete.mutation(api.assistantAccess.allow, { version })
    const first = await saved()
    expect(first).toEqual({ version, allowedAt: expect.any(Number) })
    await asAthlete.mutation(api.assistantAccess.allow, { version })
    expect(await saved()).toEqual(first)

    await asAthlete.mutation(api.assistantAccess.revoke, {})
    const revoked = await saved()
    expect(revoked).toEqual({ ...first, revokedAt: expect.any(Number) })
    await asAthlete.mutation(api.assistantAccess.revoke, {})
    expect(await saved()).toEqual(revoked)

    await asAthlete.mutation(api.assistantAccess.allow, { version })
    expect(await saved()).toEqual({ version, allowedAt: expect.any(Number) })
  })

  it('refuses a yes to an outdated disclosure', async () => {
    const { asAthlete, saved } = await unanswered()
    await expect(asAthlete.mutation(api.assistantAccess.allow, { version: 'old' })).rejects.toThrow(
      /assistant_disclosure_outdated/
    )
    expect(await saved()).toBeNull()
  })

  it('saves nothing when access was never on', async () => {
    const { asAthlete, saved } = await unanswered()
    await asAthlete.mutation(api.assistantAccess.revoke, {})
    expect(await saved()).toBeNull()
  })

  it('needs the app sign-in', async () => {
    const { t, saved } = await unanswered()
    await expect(t.mutation(api.assistantAccess.allow, { version })).rejects.toThrow(
      /Not authenticated/
    )
    await expect(t.mutation(api.assistantAccess.revoke, {})).rejects.toThrow(/Not authenticated/)
    expect(await saved()).toBeNull()
  })

  it('goes with the account when it is deleted', async () => {
    const { t, asAthlete, saved } = await unanswered()
    await asAthlete.mutation(api.assistantAccess.allow, { version })
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"results":[]}'))
    try {
      await t.mutation(internal.users.purgeAthleteRecords, { clerkId: 'clerk_athlete' })
      await t.finishAllScheduledFunctions(jest.runAllTimers)
    } finally {
      fetchMock.mockRestore()
      jest.useRealTimers()
    }
    expect(await saved()).toBeNull()
    await expect(
      t.query(internal.chatHands.readProgram, { clerkId: 'clerk_athlete' })
    ).rejects.toThrow(/assistant_access_off/)
  })
})

describe('assistant access is for adults', () => {
  const read = ({ t }: Pick<Fixture, 't'>) =>
    t.query(internal.chatHands.readProgram, { clerkId: 'clerk_athlete' })

  it('needs every age record to say adult', () => {
    const ok = (programAgeGroup: unknown, intakeAgeGroup: unknown, terms = {}) =>
      assistantAgeEligible({ programAgeGroup, intakeAgeGroup, ...terms })
    expect(ok('18-35', '18-35')).toBe(true)
    expect(ok('36+', '18-35')).toBe(true)
    for (const other of ['14-17', '10-13', '18+', '', null, undefined]) {
      expect({ other, program: ok(other, '18-35'), intake: ok('18-35', other) }).toEqual({
        other,
        program: false,
        intake: false,
      })
    }
  })

  it('follows the last terms answer, not an older one', () => {
    const ok = (terms: { termsAcceptedAt?: number; guardianConsentAcknowledgedAt?: number }) =>
      assistantAgeEligible({ programAgeGroup: '18-35', intakeAgeGroup: '18-35', ...terms })
    expect(ok({ termsAcceptedAt: 5 })).toBe(true)
    expect(ok({ termsAcceptedAt: 5, guardianConsentAcknowledgedAt: 5 })).toBe(false)
    expect(ok({ guardianConsentAcknowledgedAt: 5 })).toBe(false)
    expect(ok({ termsAcceptedAt: 9, guardianConsentAcknowledgedAt: 5 })).toBe(true)
  })

  it.each<[string, Age, Age]>([
    ['is 14-17', '14-17', '14-17'],
    ['has no age saved', undefined, undefined],
    ['has an adult program and a 14-17 intake', '18-35', '14-17'],
    ['has a 14-17 program and an adult intake', '14-17', '18-35'],
    ['has a program with no age', undefined, '18-35'],
    ['has an intake with no age', '18-35', undefined],
  ])('refuses a yes, and ignores a saved one, when the athlete %s', async (_, program, intake) => {
    const f = await fixture()
    await setAges(f, program, intake)
    await expect(read(f)).rejects.toThrow(/assistant_access_off/)
    expect(await f.asAthlete.query(api.assistantAccess.status, {})).toEqual({
      eligible: false,
      granted: true,
    })

    const g = await unanswered()
    await setAges(g, program, intake)
    await expect(g.asAthlete.mutation(api.assistantAccess.allow, { version })).rejects.toThrow(
      /assistant_adults_only/
    )
    expect(await g.saved()).toBeNull()
  })

  it('refuses without a program, and when the linked intake is gone or another athlete’s', async () => {
    const gone = await fixture()
    await gone.t.run(async (ctx) => {
      await ctx.db.delete((await ctx.db.query('intake_responses').first())!._id)
    })
    await expect(read(gone)).rejects.toThrow(/assistant_access_off/)

    const borrowed = await fixture()
    await borrowed.t.run(async (ctx) => {
      const other = await ctx.db.insert('users', {
        email: 'other@example.com',
        name: 'Other',
        clerkId: 'clerk_other',
        createdAt: 1,
      })
      const intake = (await ctx.db.query('intake_responses').first())!
      await ctx.db.patch(intake._id, { userId: other })
    })
    await expect(read(borrowed)).rejects.toThrow(/assistant_access_off/)

    const bare = await fixture()
    await bare.t.run(async (ctx) => {
      await ctx.db.delete((await ctx.db.query('user_programs').first())!._id)
    })
    await expect(read(bare)).rejects.toThrow(/assistant_access_off/)
  })

  it('offers access to an adult, and to nobody signed out', async () => {
    const f = await fixture()
    expect(await f.asAthlete.query(api.assistantAccess.status, {})).toEqual({
      eligible: true,
      granted: true,
    })
    expect(await f.t.query(api.assistantAccess.status, {})).toEqual({
      eligible: false,
      granted: false,
    })
  })

  it('still lets an athlete under 18 take back a yes', async () => {
    const f = await unanswered()
    await f.asAthlete.mutation(api.assistantAccess.allow, { version })
    await setAges(f, '14-17', '14-17')
    await f.asAthlete.mutation(api.assistantAccess.revoke, {})
    expect(await f.saved()).toMatchObject({ revokedAt: expect.any(Number) })
  })

  /** Back to an adult profile: the old yes stays off until the athlete gives a new one. */
  async function expectNewYesNeeded(f: Awaited<ReturnType<typeof unanswered>>) {
    expect(await f.saved()).toMatchObject({ revokedAt: expect.any(Number) })
    expect(await f.asAthlete.query(api.assistantAccess.status, {})).toEqual({
      eligible: true,
      granted: false,
    })
    await expect(read(f)).rejects.toThrow(/assistant_access_off/)
    await f.asAthlete.mutation(api.assistantAccess.allow, { version })
    expect(await read(f)).not.toBeNull()
  }

  const terms = (f: Fixture, ageGroup: '14-17' | '18-35') =>
    f.asAthlete.mutation(api.users.recordTermsAcceptance, {
      termsAcceptance: { termsVersion: 'v', ageGroup },
    })

  it('ends the yes when the athlete accepts the terms as 14-17 over a kept adult program', async () => {
    const f = await unanswered()
    await f.asAthlete.mutation(api.assistantAccess.allow, { version })
    await terms(f, '18-35')
    expect(await read(f)).not.toBeNull()

    await terms(f, '14-17')
    await expect(read(f)).rejects.toThrow(/assistant_access_off/)
    await f.t.run(async (ctx) => {
      const user = (await ctx.db.query('users').first())!
      // A later adult answer, without relying on the clock moving on
      await ctx.db.patch(user._id, { termsAcceptedAt: user.termsAcceptedAt! + 1 })
    })
    await expectNewYesNeeded(f)
  })

  it('ends the yes when a new intake answers 14-17', async () => {
    const f = await unanswered()
    await f.asAthlete.mutation(api.assistantAccess.allow, { version })
    const sportId = await f.t.run(async (ctx) => (await ctx.db.query('sports').first())!._id)
    const answer = (ageGroup: '14-17' | '18-35') =>
      f.asAthlete.mutation(api.userPrograms.completeIntake, {
        sportId,
        yearsOfExperience: 0,
        preferredTrainingDaysPerWeek: 3,
        ageGroup,
        intakeType: 'reassessment',
      })
    await answer('18-35')
    expect(await read(f)).not.toBeNull()
    await answer('14-17')
    await expect(read(f)).rejects.toThrow(/assistant_access_off/)
    await answer('18-35')
    await expectNewYesNeeded(f)
  })

  it('ends the yes when the program is deleted', async () => {
    const f = await unanswered()
    await f.asAthlete.mutation(api.assistantAccess.allow, { version })
    await f.asAthlete.mutation(api.userPrograms.deleteProgram, {})
    expect(await f.saved()).toMatchObject({ revokedAt: expect.any(Number) })
  })
})
