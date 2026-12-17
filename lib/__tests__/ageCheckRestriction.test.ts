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
