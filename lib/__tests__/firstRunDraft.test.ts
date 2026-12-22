import { checkMonth } from '../firstRun'
import { AGE_CHECK_RESTRICTION_KEY } from '../ageCheckRestriction'
import { createDraftStore, DRAFT_KEY, parseDraft, type DraftStorage } from '../firstRunDraft'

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

describe('dropping the age for a different person', () => {
  const finished = {
    answers: {
      sportId: 'soccer',
      trainingDays: [2, 4],
      years: '1-2' as const,
      ageGroup: '18-35' as const,
      ageCheck: 1,
    },
    lastStep: 'reveal' as const,
  }
  const plan = { sportId: 'soccer', trainingDays: [2, 4], years: '1-2' }

  it('keeps the plan and the step, says why, and survives a relaunch', async () => {
    const data = new Map<string, string>()
    const storage: DraftStorage = {
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => void data.set(key, value),
      removeItem: async (key) => void data.delete(key),
    }
    const store = createDraftStore(storage, () => 1000)
    await store.save(finished)
    await store.dropAge()
    const dropped = { answers: plan, lastStep: 'reveal', firstLaunchAt: 1000, ageDropped: true }
    expect(store.current()).toEqual(dropped)
    const relaunched = createDraftStore(storage)
    expect(await relaunched.load()).toEqual(dropped)
    // An answer that isn't an age still needs one; an age settles it.
    expect((await relaunched.save({ answers: { years: '3+' } })).ageDropped).toBe(true)
    const answered = await relaunched.save({ answers: { ageGroup: '36+', ageCheck: 1 } })
    expect(answered.ageDropped).toBeUndefined()
  })

  it('takes the age off screen at once, before slow storage writes', async () => {
    const data = new Map<string, string>()
    const release: (() => void)[] = []
    let slow = false
    const store = createDraftStore({
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => {
        if (slow) await new Promise<void>((resolve) => release.push(resolve))
        data.set(key, value)
      },
      removeItem: async () => {},
    })
    await store.save(finished)
    slow = true
    const earlier = store.save({ lastStep: 'reveal' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    const dropped = store.dropAge()
    expect(store.current()?.answers).toEqual(plan)
    // The next person's age is saved after the drop, so it stays.
    const next = store.save({ answers: { ageGroup: '14-17', ageCheck: 1 } })
    slow = false
    release.forEach((done) => done())
    await Promise.all([earlier, dropped, next])
    expect(store.current()?.answers.ageGroup).toBe('14-17')
  })

  it('does not bring the age back once storage it could not read is back', async () => {
    const data = new Map<string, string>()
    let broken = false
    const storage: DraftStorage = {
      getItem: async (key) => {
        if (broken) throw new Error('locked')
        return data.get(key) ?? null
      },
      setItem: async (key, value) => void data.set(key, value),
      removeItem: async () => {},
    }
    await createDraftStore(storage).save(finished)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    broken = true
    const store = createDraftStore(storage)
    await store.load()
    await store.dropAge()
    broken = false
    const draft = await store.load()
    warn.mockRestore()
    expect(draft.answers).toEqual(plan)
    expect(draft.ageDropped).toBe(true)
  })

  it('leaves a draft without an age as it is', async () => {
    const store = createDraftStore({
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    })
    await store.save({ answers: plan as never, lastStep: 'days' })
    const before = store.current()
    await store.dropAge()
    expect(store.current()).toEqual(before)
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
