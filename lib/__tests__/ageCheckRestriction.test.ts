import { createDraftStore, DRAFT_KEY } from '../firstRunDraft'
import {
  AGE_CHECK_RESTRICTION_KEY,
  LEGACY_AGE_GATE_KEY,
  RESTRICTION_DAYS,
  createAgeCheckRestriction,
  retryAtFor,
  type RestrictionStorage,
} from '../ageCheckRestriction'

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2026, 11, 16)

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const storage: RestrictionStorage = {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v)
    },
    removeItem: async (k) => {
      data.delete(k)
    },
  }
  return { data, storage }
}

describe('ageCheckRestriction', () => {
  it('starts unrestricted', async () => {
    const { storage } = memory()
    expect(await createAgeCheckRestriction(storage).status(T0)).toEqual({
      restricted: false,
    })
  })

  it('restricts for a fixed wait that survives a restart, storing only a time', async () => {
    const { data, storage } = memory()
    await createAgeCheckRestriction(storage).restrict(T0)
    expect([...data.entries()]).toEqual([[AGE_CHECK_RESTRICTION_KEY, String(T0)]])
    // A fresh instance stands in for a restart.
    const after = createAgeCheckRestriction(storage)
    expect(await after.status(T0 + DAY)).toEqual({
      restricted: true,
      retryAt: retryAtFor(T0),
    })
    expect(retryAtFor(T0)).toBe(T0 + RESTRICTION_DAYS * DAY)
  })

  it('lifts by itself after the wait and clears the record, so the athlete can check again', async () => {
    const { data, storage } = memory()
    const r = createAgeCheckRestriction(storage)
    await r.restrict(T0)
    expect(await r.status(retryAtFor(T0))).toEqual({ restricted: false })
    expect(data.size).toBe(0)
  })

  it('treats the first age gate flag and an unreadable record as restricted from now', async () => {
    const starts: Record<string, string>[] = [
      { [LEGACY_AGE_GATE_KEY]: '1' },
      { [AGE_CHECK_RESTRICTION_KEY]: 'x' },
    ]
    for (const initial of starts) {
      const { data, storage } = memory(initial)
      const status = await createAgeCheckRestriction(storage).status(T0)
      expect({ status, stored: data.get(AGE_CHECK_RESTRICTION_KEY) }).toEqual({
        status: { restricted: true, retryAt: retryAtFor(T0) },
        stored: String(T0),
      })
    }
  })

  it('caps a future-dated record at one wait from now', async () => {
    const { storage } = memory({
      [AGE_CHECK_RESTRICTION_KEY]: String(T0 + 365 * DAY),
    })
    expect(await createAgeCheckRestriction(storage).status(T0)).toEqual({
      restricted: true,
      retryAt: retryAtFor(T0),
    })
  })

  it('persists the corrected date across a clock change and relaunch', async () => {
    const { storage } = memory({})
    const gate = createAgeCheckRestriction(storage)
    await gate.restrict(T0 + 365 * DAY)
    expect(await gate.status(T0)).toEqual({ restricted: true, retryAt: retryAtFor(T0) })
    expect(await createAgeCheckRestriction(storage).status(retryAtFor(T0))).toEqual({
      restricted: false,
    })
  })

  it('waits for a cold draft read and durable invalidation before clearing an expired pause', async () => {
    const { storage, data } = memory()
    await createDraftStore(storage).save({
      answers: { years: 'new', ageGroup: '18-35', ageCheck: 1 },
      lastStep: 'reveal',
    })
    data.set(AGE_CHECK_RESTRICTION_KEY, String(T0))
    let release!: () => void
    const delay = new Promise<void>((resolve) => {
      release = resolve
    })
    const draft = createDraftStore({
      ...storage,
      getItem: async (key) => {
        if (key === DRAFT_KEY) await delay
        return storage.getItem(key)
      },
    })
    const loading = draft.load()
    const gate = createAgeCheckRestriction(storage, draft.invalidateAgeCheck)
    const expiring = gate.status(retryAtFor(T0))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(data.has(AGE_CHECK_RESTRICTION_KEY)).toBe(true)
    release()
    expect((await loading).answers.ageGroup).toBeUndefined()
    expect(await expiring).toEqual({ restricted: false })
    expect(data.has(AGE_CHECK_RESTRICTION_KEY)).toBe(false)
    expect((await createDraftStore(storage).load()).answers).toEqual({ years: 'new' })
  })

  it('keeps the expired marker through a failed draft write and retries on restart', async () => {
    const { storage, data } = memory()
    await createDraftStore(storage).save({ answers: { ageGroup: '18-35', ageCheck: 1 } })
    data.set(AGE_CHECK_RESTRICTION_KEY, String(T0))
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const failing = createDraftStore({
        ...storage,
        setItem: async () => {
          throw new Error('write failed')
        },
      })
      const gate = createAgeCheckRestriction(storage, failing.invalidateAgeCheck)
      expect(await gate.status(retryAtFor(T0))).toEqual({ restricted: false })
      expect(data.has(AGE_CHECK_RESTRICTION_KEY)).toBe(true)
      const reopened = createDraftStore(storage)
      await createAgeCheckRestriction(storage, reopened.invalidateAgeCheck).status(retryAtFor(T0))
      expect(data.has(AGE_CHECK_RESTRICTION_KEY)).toBe(false)
      expect((await createDraftStore(storage).load()).answers.ageGroup).toBeUndefined()
    } finally {
      warn.mockRestore()
    }
  })

  it('serializes overlapping expiry checks and a new pause', async () => {
    const { storage } = memory({ [AGE_CHECK_RESTRICTION_KEY]: String(T0) })
    let release!: () => void
    const delay = new Promise<void>((resolve) => {
      release = resolve
    })
    let entered!: () => void
    const cleaning = new Promise<void>((resolve) => {
      entered = resolve
    })
    const gate = createAgeCheckRestriction({
      ...storage,
      removeItem: async (key) => {
        entered()
        await delay
        await storage.removeItem(key)
      },
    })
    const now = retryAtFor(T0)
    const timer = gate.status(now)
    await cleaning
    const foreground = gate.status(now)
    const answer = gate.restrict(now)
    release()
    await Promise.all([timer, foreground, answer])
    expect(await createAgeCheckRestriction(storage).status(now + 1)).toEqual({
      restricted: true,
      retryAt: retryAtFor(now),
    })
  })

  it('keeps the expired timestamp if legacy cleanup is interrupted', async () => {
    const { data, storage } = memory({ [LEGACY_AGE_GATE_KEY]: '1' })
    await createAgeCheckRestriction(storage).status(T0)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const failing = createAgeCheckRestriction({
        ...storage,
        removeItem: async (key) => {
          if (key === LEGACY_AGE_GATE_KEY) throw new Error('interrupted')
          await storage.removeItem(key)
        },
      })
      expect(await failing.status(retryAtFor(T0))).toEqual({ restricted: false })
      expect(data.get(AGE_CHECK_RESTRICTION_KEY)).toBe(String(T0))
      expect(await createAgeCheckRestriction(storage).status(retryAtFor(T0) + DAY)).toEqual({
        restricted: false,
      })
      expect(data.size).toBe(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('stays restricted for the session when storage fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const failing: RestrictionStorage = {
        getItem: async () => {
          throw new Error('locked')
        },
        setItem: async () => {
          throw new Error('locked')
        },
        removeItem: async () => {
          throw new Error('locked')
        },
      }
      const r = createAgeCheckRestriction(failing)
      await r.restrict(T0)
      expect(await r.status(T0 + DAY)).toEqual({
        restricted: true,
        retryAt: retryAtFor(T0),
      })
    } finally {
      warn.mockRestore()
    }
  })
})
