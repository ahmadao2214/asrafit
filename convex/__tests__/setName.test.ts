import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'

const modules = convexModules()
const newTest = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof newTest>

async function addUser(t: TestConvex, clerkId: string, name = 'Sam') {
  const id = await t.run((ctx) =>
    ctx.db.insert('users', {
      clerkId,
      email: `${clerkId}@b.co`,
      name,
      createdAt: 1,
    })
  )
  return {
    id,
    as: t.withIdentity({ subject: clerkId, email: `${clerkId}@b.co` }),
  }
}

describe('setName (#386)', () => {
  it('saves the trimmed name to the signed-in athlete, and getCurrentUser reads it back', async () => {
    const t = newTest()
    const { id, as } = await addUser(t, 'sam')
    expect(await as.mutation(api.users.setName, { name: '  Sam Rivera  ' })).toBe('Sam Rivera')
    const row = (await t.run((ctx) => ctx.db.get(id)))!
    expect([row.name, row.email]).toEqual(['Sam Rivera', 'sam@b.co'])
    expect((await as.query(api.users.getCurrentUser, {}))?.name).toBe('Sam Rivera')
  })

  it('refuses a blank or over-50-character name and keeps the old one', async () => {
    const t = newTest()
    const { id, as } = await addUser(t, 'sam')
    await expect(as.mutation(api.users.setName, { name: '   ' })).rejects.toThrow(
      'Enter a name of 1 to 50 characters.'
    )
    await expect(as.mutation(api.users.setName, { name: 'a'.repeat(51) })).rejects.toThrow()
    await as.mutation(api.users.setName, { name: 'a'.repeat(50) })
    expect((await t.run((ctx) => ctx.db.get(id)))?.name).toBe('a'.repeat(50))
  })

  it('changes only the caller, takes no other field, and refuses no session', async () => {
    const t = newTest()
    const sam = await addUser(t, 'sam')
    const alex = await addUser(t, 'alex', 'Alex')
    await sam.as.mutation(api.users.setName, { name: 'Samuel' })
    expect((await t.run((ctx) => ctx.db.get(alex.id)))?.name).toBe('Alex')
    await expect(
      sam.as.mutation(api.users.setName, {
        name: 'X',
        email: 'x@y.co',
      } as never)
    ).rejects.toThrow()
    await expect(t.mutation(api.users.setName, { name: 'Nobody' })).rejects.toThrow()
  })
})
