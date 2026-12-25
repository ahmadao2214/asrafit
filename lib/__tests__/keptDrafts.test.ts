import { GYM } from '../../jest/workoutFixture'
import type { Kept } from '../draftSync'
import { createKeptDrafts } from '../keptDrafts'
import { planDraft } from '../workoutDraft'

function phone() {
  const held = new Map<string, string>()
  const storage = {
    getItem: async (key: string) => held.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      if (new TextEncoder().encode(value).length > 2048) throw new Error('too long')
      held.set(key, value)
    },
    removeItem: async (key: string) => void held.delete(key),
  }
  let made = 0
  return { held, storage, open: () => createKeptDrafts(storage, () => `phone-${++made}`) }
}

const kept = (exercises: number): Kept => ({
  draft: {
    ...planDraft(GYM),
    order: Array.from({ length: exercises }, (_, i) => `exercise_with_a_long_name_${i}_é`),
  },
  planKey: 'plan',
  version: 3,
})

describe('what a phone keeps', () => {
  it('has one name for itself, also after a restart', async () => {
    const { open } = phone()
    const first = open()
    expect(await Promise.all([first.device(), first.device()])).toEqual(['phone-1', 'phone-1'])
    expect(await open().device()).toBe('phone-1')
  })

  it('has a name for as long as it is open when nothing can be written', async () => {
    const drafts = createKeptDrafts(
      {
        getItem: () => Promise.reject(new Error('locked')),
        setItem: () => Promise.reject(new Error('locked')),
        removeItem: () => Promise.reject(new Error('locked')),
      },
      () => 'phone'
    )
    expect(await drafts.device()).toBe('phone')
    expect(await drafts.read('a')).toBeNull()
  })

  it('gives back a change of any length, per workout', async () => {
    const { open } = phone()
    await open().keep('user|a', kept(200))
    await open().keep('user|b', kept(1))
    expect(await open().read('user|a')).toEqual(kept(200))
    expect(await open().read('user|b')).toEqual(kept(1))
    expect(await open().read('user|c')).toBeNull()
  })

  it('leaves nothing behind', async () => {
    const { open, held } = phone()
    const drafts = open()
    await drafts.keep('a', kept(200))
    await drafts.keep('a', kept(1))
    expect(held.size).toBe(2)
    await drafts.forget('a')
    expect([...held.keys()]).toEqual([])
  })

  it('ends a quick keep and forget in that order', async () => {
    const { open } = phone()
    const drafts = open()
    void drafts.keep('a', kept(100))
    void drafts.forget('a')
    expect(await drafts.read('a')).toBeNull()
  })

  it('lets go of one change, never of a newer one kept at that moment', async () => {
    const { open } = phone()
    const drafts = open()
    const isOf = (exercises: number) => (it: Kept) => it.draft.order?.length === exercises
    await drafts.keep('a', kept(1))
    void drafts.keep('a', kept(2))
    await drafts.forget('a', isOf(1))
    expect(await drafts.read('a')).toEqual(kept(2))
    await drafts.forget('a', isOf(2))
    expect(await drafts.read('a')).toBeNull()
  })

  it('has a change storage didn’t take for as long as it is open', async () => {
    const { open, storage } = phone()
    await open().keep('a', kept(1))
    const full = createKeptDrafts(
      { ...storage, setItem: () => Promise.reject(new Error('full')) },
      () => 'phone'
    )
    await full.keep('a', kept(2)).catch(() => undefined)
    expect(await full.read('a')).toEqual(kept(2))
    await full.forget('a')
    expect(await full.read('a')).toBeNull()
  })

  it('has the last whole change wherever a write stops, and leaves nothing behind', async () => {
    const outcomes = new Set<string>()
    for (let stop = 0; stop < 40; stop++) {
      const { open, held, storage } = phone()
      await open().keep('a', kept(100))
      let writes = 0
      const failing = (work: (...args: never[]) => Promise<void>) =>
        (async (...args: never[]) => {
          if (writes++ >= stop) throw new Error('closed')
          return work(...args)
        }) as never
      const cut = createKeptDrafts(
        { ...storage, setItem: failing(storage.setItem), removeItem: failing(storage.removeItem) },
        () => 'phone'
      )
      await cut.keep('a', kept(200)).catch(() => undefined)
      const read = (await open().read('a'))?.draft.order?.length
      outcomes.add(String(read))
      await open().keep('a', kept(1))
      expect(await open().read('a')).toEqual(kept(1))
      expect(held.size).toBe(2)
    }
    expect([...outcomes]).toEqual(['100', '200'])
  })

  it('reads a draft cut short as nothing', async () => {
    const { open, held } = phone()
    await open().keep('a', kept(200))
    held.delete('workoutDraft.a.a1')
    expect(await open().read('a')).toBeNull()
  })
})
