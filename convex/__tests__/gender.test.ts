import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import { GENDER_CHOICES, genderToSave } from '../../lib/gender'
import { convexModules } from '../../jest/convexModules'

const modules = convexModules()
const newTest = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof newTest>

async function addUser(t: TestConvex, clerkId: string) {
  const id = await t.run((ctx) =>
    ctx.db.insert('users', { clerkId, email: `${clerkId}@b.co`, name: 'Sam', createdAt: 1 })
  )
  return { id, as: t.withIdentity({ subject: clerkId }) }
}

describe('setGender', () => {
  it('saves every choice the app offers, and clears on Prefer not to say', async () => {
    const t = newTest()
    const { id, as } = await addUser(t, 'sam')
    for (const { value } of GENDER_CHOICES) {
      await as.mutation(api.users.setGender, { gender: 'boy_man' })
      await as.mutation(api.users.setGender, { gender: genderToSave(value) })
      const row = (await t.run((ctx) => ctx.db.get(id)))!
      if (value === 'prefer_not_to_say') expect('gender' in row).toBe(false)
      else expect(row.gender).toBe(value)
    }
  })

  it('changes only the signed-in athlete, and refuses free text or no session', async () => {
    const t = newTest()
    const sam = await addUser(t, 'sam')
    const alex = await addUser(t, 'alex')
    await sam.as.mutation(api.users.setGender, { gender: 'nonbinary' })
    expect((await t.run((ctx) => ctx.db.get(alex.id)))?.gender).toBeUndefined()
    expect((await sam.as.query(api.users.getCurrentUser, {}))?.gender).toBe('nonbinary')
    expect(await alex.as.query(api.users.getCurrentUser, { clerkId: 'sam' })).toBeNull()
    await expect(
      sam.as.mutation(api.users.setGender, { gender: 'anything' as never })
    ).rejects.toThrow()
    await expect(t.mutation(api.users.setGender, { gender: null })).rejects.toThrow()
  })

  it('stays out of the pilot report and the debug user list', async () => {
    const t = newTest()
    const { as } = await addUser(t, 'sam')
    await as.mutation(api.users.setGender, { gender: 'another_gender' })
    const reports = [
      await t.query(internal.debug.searchUsersByEmail, {}),
      await t.query(internal.pilotMetrics.getPilotScorecard, { includeInternal: true }),
    ]
    expect(JSON.stringify(reports)).not.toMatch(/gender/)
  })

  it('goes with the account when it is deleted', async () => {
    // Deletion schedules telemetry cleanup; finish it here, not during another file.
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"results":[]}'))
    try {
      const t = newTest()
      const { id, as } = await addUser(t, 'sam')
      await as.mutation(api.users.setGender, { gender: 'girl_woman' })
      await t.mutation(internal.users.purgeAthleteRecords, { clerkId: 'sam' })
      await t.finishAllScheduledFunctions(jest.runAllTimers)
      expect(await t.run((ctx) => ctx.db.get(id))).toBeNull()
    } finally {
      fetchMock.mockRestore()
      jest.useRealTimers()
    }
  })
})
