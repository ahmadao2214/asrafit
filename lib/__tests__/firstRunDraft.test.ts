import { checkMonth } from '../firstRun'
import { AGE_CHECK_RESTRICTION_KEY } from '../ageCheckRestriction'
import {
  createDraftStore,
  DRAFT_KEY,
  isTheirs,
  parseDraft,
  type DraftStorage,
} from '../firstRunDraft'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const storage: DraftStorage = {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value)
    },
    removeItem: async (key) => {
      data.delete(key)
    },
  }
  return { storage, data }
}

function brokenStorage(): DraftStorage {
  const fail = async () => {
    throw new Error('storage unavailable')
  }
  return { getItem: fail, setItem: fail, removeItem: fail }
}

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('createDraftStore', () => {
  it('invalidates a previously checked draft after an interrupted restriction write sequence', async () => {
    const { storage, data } = memoryStorage()
    await createDraftStore(storage).save({
      answers: { years: 'new', ageGroup: '18-35', ageCheck: 1 },
      lastStep: 'reveal',
    })
    data.set(AGE_CHECK_RESTRICTION_KEY, String(Date.now()))
    expect(await createDraftStore(storage).load()).toMatchObject({
      answers: { years: 'new' },
      lastStep: 'about',
    })
    data.delete(AGE_CHECK_RESTRICTION_KEY)
    expect((await createDraftStore(storage).load()).answers).toEqual({ years: 'new' })
  })

  it('creates an empty draft with firstLaunchAt on first load', async () => {
    const { storage, data } = memoryStorage()
    const draft = await createDraftStore(storage, () => 1000).load()
    expect(draft).toEqual({ answers: {}, lastStep: 'promise', firstLaunchAt: 1000 })
    expect(data.has(DRAFT_KEY)).toBe(true)
  })

  it('round-trips answers and the last step across app launches', async () => {
    const { storage } = memoryStorage()
    const first = createDraftStore(storage, () => 1000)
    await first.save({ answers: { sportId: 's1' }, lastStep: 'season' })
    await first.save({ answers: { seasonStart: null, trainingDays: [1, 3, 5] }, lastStep: 'days' })

    const reopened = await createDraftStore(storage, () => 9999).load()
    expect(reopened).toEqual({
      answers: { sportId: 's1', seasonStart: null, trainingDays: [1, 3, 5] },
      lastStep: 'days',
      firstLaunchAt: 1000,
    })
  })

  it('never changes firstLaunchAt once it is set', async () => {
    const { storage } = memoryStorage()
    let clock = 1000
    const store = createDraftStore(storage, () => clock)
    await store.load()
    clock = 5000
    const saved = await store.save({
      answers: { years: '3+' },
      // A caller can't smuggle a new time in through the patch.
      ...({ firstLaunchAt: 42 } as object),
    })
    expect(saved.firstLaunchAt).toBe(1000)
    expect((await createDraftStore(storage, () => clock).load()).firstLaunchAt).toBe(1000)
  })

  it('keeps every answer when saves arrive together', async () => {
    const { storage } = memoryStorage()
    const store = createDraftStore(storage, () => 1000)
    await Promise.all([
      store.save({ answers: { sportId: 's1' } }),
      store.save({ answers: { ageGroup: '18-35', ageCheck: 1 } }),
      store.save({ answers: { years: 'new' }, lastStep: 'about' }),
    ])
    const reopened = await createDraftStore(storage).load()
    expect(reopened.answers).toEqual({
      sportId: 's1',
      ageGroup: '18-35',
      ageCheck: 1,
      years: 'new',
    })
    expect(reopened.lastStep).toBe('about')
  })

  it('shows a saved answer before slow storage finishes writing', async () => {
    const { storage, data } = memoryStorage()
    const store = createDraftStore(storage, () => 1000)
    await store.load()
    let finishWrite = () => {}
    storage.setItem = (key, value) =>
      new Promise<void>((resolve) => {
        finishWrite = () => {
          data.set(key, value)
          resolve()
        }
      })
    const seen: (number[] | undefined)[] = []
    store.subscribe(() => seen.push(store.current()?.answers.trainingDays))
    const saving = store.save({ answers: { trainingDays: [1, 3, 5, 6] } })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(seen).toEqual([[1, 3, 5, 6]])
    finishWrite()
    await saving
    expect(JSON.parse(data.get(DRAFT_KEY)!).answers.trainingDays).toEqual([1, 3, 5, 6])
  })

  it('clear removes everything', async () => {
    const { storage, data } = memoryStorage()
    const store = createDraftStore(storage, () => 1000)
    await store.save({ answers: { sportId: 's1' }, lastStep: 'reveal' })
    await store.clear()
    expect(data.has(DRAFT_KEY)).toBe(false)
  })

  it('keeps cleared answers gone when the delete fails', async () => {
    const { storage } = memoryStorage()
    const store = createDraftStore(
      {
        ...storage,
        removeItem: async () => {
          throw new Error('keychain busy')
        },
      },
      () => 1000
    )
    await store.save({ answers: { sportId: 's1' }, lastStep: 'reveal' })
    await store.clear()
    expect(await store.load()).toMatchObject({ answers: {}, lastStep: 'promise' })
    expect((await createDraftStore(storage).load()).answers).toEqual({})
  })

  it('tells subscribers about loads, saves and clears', async () => {
    const { storage } = memoryStorage()
    const store = createDraftStore(storage, () => 1000)
    const seen: (string | null)[] = []
    const unsubscribe = store.subscribe(() => seen.push(store.current()?.lastStep ?? null))
    expect(store.current()).toBeNull()
    await store.load()
    await store.save({ lastStep: 'sport' })
    await store.clear()
    unsubscribe()
    await store.load()
    expect(seen).toEqual(['promise', 'sport', null])
  })

  it('loads corrupt data as an empty draft', async () => {
    const { storage } = memoryStorage({ [DRAFT_KEY]: '{not json' })
    const draft = await createDraftStore(storage, () => 2000).load()
    expect(draft).toEqual({ answers: {}, lastStep: 'promise', firstLaunchAt: 2000 })
  })

  it('does not write over stored answers when a read fails', async () => {
    const { storage, data } = memoryStorage()
    await createDraftStore(storage, () => 1000).save({
      answers: { sportId: 's1' },
      lastStep: 'days',
    })
    const saved = data.get(DRAFT_KEY)
    const flaky: DraftStorage = {
      ...storage,
      getItem: async () => {
        throw new Error('keychain locked')
      },
    }
    const draft = await createDraftStore(flaky, () => 5000).load()
    expect(draft.answers).toEqual({})
    expect(data.get(DRAFT_KEY)).toBe(saved)
  })

  it('reads again after a failed read instead of saving an empty draft over it', async () => {
    const { storage, data } = memoryStorage()
    await createDraftStore(storage, () => 1000).save({
      answers: { sportId: 's1' },
      lastStep: 'days',
    })
    let failures = 1
    const flaky: DraftStorage = {
      ...storage,
      getItem: async (key) => {
        if (failures-- > 0) throw new Error('keychain locked')
        return storage.getItem(key)
      },
    }
    const store = createDraftStore(flaky, () => 5000)
    expect((await store.load()).answers).toEqual({})
    // The promise screen reaching its step on launch
    const saved = await store.save({ lastStep: 'promise' })
    expect(saved.answers).toEqual({ sportId: 's1' })
    expect(JSON.parse(data.get(DRAFT_KEY)!).answers).toEqual({ sportId: 's1' })
  })

  it('does not write over storage it still cannot read, then merges once it can', async () => {
    const { storage, data } = memoryStorage()
    await createDraftStore(storage, () => 1000).save({
      answers: { sportId: 's1', seasonStart: null, trainingDays: [1, 3, 5] },
      lastStep: 'about',
    })
    const saved = data.get(DRAFT_KEY)
    let failures = 3
    const flaky: DraftStorage = {
      ...storage,
      getItem: async (key) => {
        if (failures-- > 0) throw new Error('keychain locked')
        return storage.getItem(key)
      },
    }
    const store = createDraftStore(flaky, () => 5000)
    await store.load()
    await store.save({ lastStep: 'promise' })
    await store.save({ answers: { sportId: 's2' } })
    expect(data.get(DRAFT_KEY)).toBe(saved)

    await store.save({ answers: { ageGroup: '18-35' } })
    expect(JSON.parse(data.get(DRAFT_KEY)!)).toEqual({
      answers: { sportId: 's2', seasonStart: null, trainingDays: [1, 3, 5], ageGroup: '18-35' },
      lastStep: 'about',
      firstLaunchAt: 1000,
    })
  })

  it('falls back to an empty draft when storage fails', async () => {
    const store = createDraftStore(brokenStorage(), () => 3000)
    expect(await store.load()).toEqual({ answers: {}, lastStep: 'promise', firstLaunchAt: 3000 })
    const saved = await store.save({ answers: { sportId: 's1' } })
    expect(saved.answers).toEqual({ sportId: 's1' })
    await expect(store.clear()).resolves.toBeUndefined()
  })
})

describe('answers that belong to one account', () => {
  const alice = {
    answers: { sportId: 'soccer', trainingDays: [2, 4] },
    lastStep: 'reveal' as const,
  }
  const empty = { answers: {}, lastStep: 'promise', firstLaunchAt: 1000 }
  function device() {
    const data = new Map<string, string>()
    const state = { broken: false }
    const storage: DraftStorage = {
      getItem: async (key) => {
        if (state.broken) throw new Error('locked')
        return data.get(key) ?? null
      },
      setItem: async (key, value) => void data.set(key, value),
      removeItem: async (key) => void data.delete(key),
    }
    return {
      state,
      open: () => createDraftStore(storage, () => 1000),
      stored: () => parseDraft(data.get(DRAFT_KEY) ?? null),
    }
  }

  it('goes to the first account that signs in, with everything in it', async () => {
    const { open, stored } = device()
    const store = open()
    await store.save(alice, null)
    expect(stored()?.account).toBeUndefined()
    expect(await store.load('alice')).toMatchObject({ ...alice, account: 'alice' })
    expect(stored()).toMatchObject({ ...alice, account: 'alice' })
  })

  it.each([
    ['another account', 'bob'],
    ['nobody', null],
  ])('starts empty for %s, from the opening screen only', async (_who, account) => {
    const { open, stored } = device()
    await open().save(alice, 'alice')
    const store = open()
    expect(isTheirs(await store.load(account), account)).toBe(false)
    // A late write for them, or their late cleanup, leaves it alone.
    await store.save({ answers: { sportId: 'golf' }, lastStep: 'reveal' }, account)
    await store.clear(account)
    expect(stored()).toMatchObject({ ...alice, account: 'alice' })

    const mine = account ? { ...empty, account } : empty
    expect(await store.save({ lastStep: 'promise' }, account)).toEqual(mine)
    expect(stored()).toEqual(mine)
  })

  it('doesn’t give a second tab’s copy to the next account once somebody has taken it', async () => {
    const { open, stored } = device()
    const [tab, asleep] = [open(), open()]
    await tab.save(alice, null)
    await asleep.load(null)
    await tab.load('alice')
    expect(isTheirs(await asleep.load('bob'), 'bob')).toBe(false)
    expect(stored()).toMatchObject({ ...alice, account: 'alice' })
  })

  it('takes nothing from the first account once the next one has started', async () => {
    const { open, stored } = device()
    const store = open()
    await store.save(alice, 'alice')
    await store.save({ lastStep: 'promise' }, 'bob')
    await store.save({ answers: { sportId: 'golf' }, lastStep: 'sport' }, 'bob')
    await store.save({ answers: { trainingDays: [6] }, lastStep: 'days' }, 'alice')
    await store.clear('alice')
    expect(await store.load('bob')).toMatchObject({ answers: { sportId: 'golf' } })
    expect(stored()?.answers).toEqual({ sportId: 'golf' })
  })

  it('discards nothing while the account is unknown', async () => {
    const { open, stored } = device()
    await open().save(alice, 'alice')
    expect(await open().load(undefined)).toMatchObject({ ...alice, account: 'alice' })
    expect(stored()).toMatchObject({ ...alice, account: 'alice' })
  })

  it('never merges another account’s draft when storage it could not read is back', async () => {
    const { open, state, stored } = device()
    await open().save(alice, 'alice')
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    state.broken = true
    const store = open()
    await store.load('bob')
    await store.save({ answers: { years: '3+' } }, 'bob')
    expect(stored()?.account).toBe('alice')
    state.broken = false
    const bobs = { ...empty, answers: { years: '3+' }, account: 'bob' }
    // An expired pause reads without an account, and must not merge them either.
    await store.invalidateAgeCheck()
    expect(stored()).toEqual(bobs)
    expect(await store.load('bob')).toEqual(bobs)
    warn.mockRestore()
  })
})

describe('parseDraft', () => {
  it('drops answers that are not well formed', () => {
    const draft = parseDraft(
      JSON.stringify({
        firstLaunchAt: 1000,
        lastStep: 'nowhere',
        answers: {
          sportId: 's1',
          seasonStart: 'next spring',
          trainingDays: [1, 9],
          ageGroup: '10-13',
          years: '3+',
        },
      })
    )
    expect(draft).toEqual({
      answers: { sportId: 's1', years: '3+' },
      lastStep: 'promise',
      firstLaunchAt: 1000,
    })
  })

  it('keeps an age group only with the current birth month check behind it', () => {
    const parse = (answers: Record<string, unknown>) =>
      parseDraft(JSON.stringify({ firstLaunchAt: 1000, lastStep: 'reveal', answers }))?.answers
    expect([
      parse({ ageGroup: '18-35' }),
      parse({ ageGroup: '18-35', ageCheck: 0 }),
      parse({ ageGroup: '18-35', ageCheck: '1' }),
      parse({ ageCheck: 1 }),
      parse({ ageGroup: '14-17', ageCheck: 1 }),
      parse({ ageGroup: '14-17', ageCheck: 1, ageCheckedMonth: checkMonth() - 1 }),
      parse({ ageGroup: '14-17', ageCheck: 1, ageCheckedMonth: checkMonth() }),
    ]).toEqual([
      {},
      {},
      {},
      {},
      {},
      {},
      { ageGroup: '14-17', ageCheck: 1, ageCheckedMonth: checkMonth() },
    ])
  })

  it('never keeps a birth month or year', () => {
    const answers = parseDraft(
      JSON.stringify({
        firstLaunchAt: 1000,
        lastStep: 'about',
        answers: {
          birthMonth: 5,
          birthYear: 2010,
          ageGroup: '14-17',
          ageCheck: 1,
          ageCheckedMonth: checkMonth(),
        },
      })
    )?.answers
    expect(answers).toEqual({ ageGroup: '14-17', ageCheck: 1, ageCheckedMonth: checkMonth() })
  })

  it('keeps "No set season" and a real date', () => {
    expect(
      parseDraft(JSON.stringify({ firstLaunchAt: 1, answers: { seasonStart: null } }))?.answers
    ).toEqual({
      seasonStart: null,
    })
    expect(
      parseDraft(JSON.stringify({ firstLaunchAt: 1, answers: { seasonStart: '2027-03-01' } }))
        ?.answers
    ).toEqual({ seasonStart: '2027-03-01' })
  })

  it('rejects a draft with no first launch time', () => {
    expect(parseDraft(JSON.stringify({ answers: {} }))).toBeNull()
    expect(parseDraft('null')).toBeNull()
    expect(parseDraft(null)).toBeNull()
  })
})

describe('the equipment step in the draft', () => {
  const draft = (answers: unknown, lastStep = 'equipment') =>
    parseDraft(JSON.stringify({ answers, lastStep, firstLaunchAt: 1 }))

  it('resumes on the equipment step', () => {
    expect(draft({})?.lastStep).toBe('equipment')
  })

  it('keeps the choice and the remembered gear, dropping anything unknown', () => {
    expect(
      draft({
        equipmentSetup: { mode: 'gym', gear: [] },
        equipmentPreset: 'gym',
        homeGear: ['band', 'jetpack', 'band', 'dumbbell'],
      })?.answers
    ).toEqual({
      equipmentSetup: { mode: 'gym', gear: [] },
      equipmentPreset: 'gym',
      homeGear: ['dumbbell', 'band'],
    })
    expect(draft({ equipmentPreset: 'garage', homeGear: 'band' })?.answers).toEqual({})
  })

  it('still reads a draft saved before the step existed', () => {
    const old = draft(
      { sportId: 's', trainingDays: [1, 3], equipmentSetup: { mode: 'home', gear: ['bench'] } },
      'about'
    )
    expect(old?.lastStep).toBe('about')
    expect(old?.answers).toEqual({
      sportId: 's',
      trainingDays: [1, 3],
      equipmentSetup: { mode: 'home', gear: ['bench'] },
    })
  })

  it('round-trips the equipment answers across launches', async () => {
    const { storage } = memoryStorage()
    await createDraftStore(storage, () => 1000).save({
      answers: {
        equipmentSetup: { mode: 'home', gear: [] },
        equipmentPreset: 'home',
        homeGear: [],
      },
      lastStep: 'equipment',
    })
    expect(await createDraftStore(storage).load()).toMatchObject({
      answers: {
        equipmentPreset: 'home',
        homeGear: [],
        equipmentSetup: { mode: 'home', gear: [] },
      },
      lastStep: 'equipment',
    })
  })
})
