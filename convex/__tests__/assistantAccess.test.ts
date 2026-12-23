import { api, internal } from '../_generated/api'
import { TOOLS } from '../mcpProtocol'
import { ASSISTANT_ACCESS_VERSION, assistantAccessAllowed } from '../../lib/assistantAccess'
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
      /assistant_unavailable/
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
    expect({ version, tools: TOOLS.map((tool) => tool.name) }).toEqual({
      version: '2026-12-22.1',
      tools: [
        'read_program',
        'read_today',
        'read_day',
        'read_schedule',
        'read_history',
        'read_exercise',
        'preview_reorder',
        'commit_reorder',
        'preview_swap',
        'commit_swap',
        'preview_move',
        'commit_move',
        'preview_training_days',
        'commit_training_days',
        'preview_equipment',
        'commit_equipment',
        'preview_today',
        'commit_today',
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

describe('assistant access is for every athlete', () => {
  const read = ({ t }: Pick<Fixture, 't'>) =>
    t.query(internal.chatHands.readProgram, { clerkId: 'clerk_athlete' })

  it.each<[string, Age, Age]>([
    ['is 14-17', '14-17', '14-17'],
    ['has no age saved', undefined, undefined],
    ['has ages that disagree', '18-35', '14-17'],
    ['is an adult', '36+', '36+'],
  ])('is off until an athlete who %s turns it on', async (_, program, intake) => {
    const f = await unanswered()
    await setAges(f, program, intake)
    // The last terms answer doesn't matter either
    await f.asAthlete.mutation(api.users.recordTermsAcceptance, {
      termsAcceptance: { termsVersion: 'v', ageGroup: '14-17' },
    })
    expect(await f.asAthlete.query(api.assistantAccess.status, {})).toEqual({
      eligible: true,
      granted: false,
    })
    await expect(read(f)).rejects.toThrow(/assistant_access_off/)

    await f.asAthlete.mutation(api.assistantAccess.allow, { version })
    expect(await read(f)).not.toBeNull()
    await f.asAthlete.mutation(api.assistantAccess.revoke, {})
    await expect(read(f)).rejects.toThrow(/assistant_access_off/)
  })

  it('offers nothing to anyone signed out', async () => {
    const { t } = await fixture()
    expect(await t.query(api.assistantAccess.status, {})).toEqual({
      eligible: false,
      granted: false,
    })
  })

  it('has nothing to read once the program is deleted', async () => {
    const f = await fixture()
    await f.asAthlete.mutation(api.userPrograms.deleteProgram, {})
    expect(await read(f)).toBeNull()
  })
})
