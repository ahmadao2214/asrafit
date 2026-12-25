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

  it('reads a draft cut short as nothing', async () => {
    const { open, held } = phone()
    await open().keep('a', kept(200))
    held.delete('workoutDraft.a.1')
    expect(await open().read('a')).toBeNull()
  })
})
