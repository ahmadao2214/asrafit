import { createKeptSets, trackSending, whenSentFromToday, type KeptLog } from '../keptSets'

const log = (weight: number, sessionId = 'session'): KeptLog => ({
  sessionId,
  exercises: Array.from({ length: 12 }, () => ({
    exerciseId: 'exercise_with_a_long_id',
    completed: false,
    skipped: false,
    sets: Array.from({ length: 4 }, () => ({ completed: true, skipped: false, weight })),
  })),
})

it('keeps a whole log over a restart, says at once that it is there, and leaves nothing behind', async () => {
  const held = new Map<string, string>()
  const open = () =>
    createKeptSets(
      {
        getItem: async (key) => held.get(key) ?? null,
        setItem: async (key, value) => {
          if (value.length > 2048) throw new Error('too long')
          held.set(key, value)
        },
        removeItem: async (key) => void held.delete(key),
      },
      (key) => held.get(key) ?? null
    )
  expect(open().has('user|a')).toBe(false)
  await open().keep('user|a', log(100))
  await open().keep('user|a', log(105))
  await open().keep('user|a', log(60, 'next'))
  expect(open().has('user|a')).toBe(true)
  expect(open().has('user|b')).toBe(false)
  expect(await open().read('user|b')).toEqual([])
  expect(await open().read('user|a')).toEqual([log(105), log(60, 'next')])
  // An answer to an older log lets go of nothing
  await open().forget('user|a', log(100))
  expect(await open().read('user|a')).toHaveLength(2)
  await open().forget('user|a', log(105))
  expect(await open().read('user|a')).toEqual([log(60, 'next')])
  await open().forget('user|a', log(60, 'next'))
  expect(held.size).toBe(0)
})

it('holds them while the app is open when the phone can’t write', async () => {
  const fail = () => Promise.reject(new Error('locked'))
  const sets = createKeptSets({ getItem: fail, setItem: fail, removeItem: fail }, () => {
    throw new Error('locked')
  })
  expect(sets.has('user')).toBe(false)
  await sets.keep('user', log(100)).catch(() => undefined)
  expect(sets.has('user')).toBe(true)
  expect(await sets.read('user')).toEqual([log(100)])
})

it('lets go of nothing, and writes over nothing, while the phone can’t read', async () => {
  const held = new Map<string, string>()
  let isLocked = false
  const sets = createKeptSets(
    {
      getItem: async (key) => {
        if (isLocked) throw new Error('locked')
        return held.get(key) ?? null
      },
      setItem: async (key, value) => void held.set(key, value),
      removeItem: async (key) => void held.delete(key),
    },
    (key) => held.get(key) ?? null
  )
  await sets.keep('user', log(1, 'one'))
  await sets.keep('user', log(2, 'two'))
  isLocked = true
  await sets.forget('user', log(2, 'two')).catch(() => undefined)
  await sets.keep('user', log(3, 'three')).catch(() => undefined)
  isLocked = false
  expect(await sets.read('user')).toEqual([log(1, 'one'), log(3, 'three')])
  await sets.keep('user', log(4, 'four'))
  expect(await sets.read('user')).toEqual([log(1, 'one'), log(3, 'three'), log(4, 'four')])
})

it('writes over a log only while it is still the one it was made from, and clears them all', async () => {
  const held = new Map<string, string>()
  const sets = createKeptSets(
    {
      getItem: async (key) => held.get(key) ?? null,
      setItem: async (key, value) => void held.set(key, value),
      removeItem: async (key) => void held.delete(key),
    },
    (key) => held.get(key) ?? null
  )
  await sets.keep('user', log(100))
  await sets.keep('user', { ...log(100), sent: [] }, log(90))
  expect(await sets.read('user')).toEqual([log(100)])
  await sets.keep('user', { ...log(100), sent: [] }, log(100))
  expect(await sets.read('user')).toEqual([{ ...log(100), sent: [] }])
  await sets.keep('user', log(60, 'next'))
  await sets.keep('other', log(1))
  await sets.clear('user')
  expect([sets.has('user'), sets.has('other')]).toEqual([false, true])
})

it('waits for what Today sent, not for a workout’s own save', async () => {
  let waited = 0
  const wait = (id: string) => whenSentFromToday(id, 20).then(() => waited++)
  const never = new Promise(() => {})
  void trackSending(log(1, 'own'), never)
  void trackSending(log(1, 'today'), never, true)
  void wait('own')
  void wait('today')
  await new Promise((go) => setImmediate(go))
  expect(waited).toBe(1)
  await new Promise((go) => setTimeout(go, 40))
  expect(waited).toBe(2)
})
