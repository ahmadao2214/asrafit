import { DRAFT_KEY, type FirstRunDraft } from '../firstRunDraft'

function storage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

it('restores the Google tab’s answers and leaves a competing draft available after save', async () => {
  const localStorage = storage()
  const sessionStorage = storage()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage },
  })
  try {
    const approved: FirstRunDraft = {
      firstLaunchAt: 1000,
      lastStep: 'reveal',
      answers: { sportId: 'basketball', trainingDays: [1, 3, 5] },
    }
    const competing = {
      ...approved,
      answers: { sportId: 'soccer', trainingDays: [2, 4] },
    }
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(approved))
    localStorage.setItem(DRAFT_KEY, JSON.stringify(competing))
    const { firstRunDraft } =
      require('../firstRunStorage.web') as typeof import('../firstRunStorage.web')
    expect(await firstRunDraft.load()).toEqual(approved)
    await firstRunDraft.save({ lastStep: 'reveal' })
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!)).toEqual(competing)
    await firstRunDraft.clear()
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull()
    expect(await firstRunDraft.load()).toEqual(competing)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

it('rejects checked ages from both web drafts without overwriting either training plan', async () => {
  const localStorage = storage()
  const sessionStorage = storage()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage },
  })
  try {
    const { createWebDraftStore } =
      require('../firstRunStorage.web') as typeof import('../firstRunStorage.web')
    const firstRunDraft = createWebDraftStore()
    const { createWebAgeCheckRestriction } =
      require('../ageCheckRestrictionStorage.web') as typeof import('../ageCheckRestrictionStorage.web')
    const { retryAtFor } =
      require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
    const gate = createWebAgeCheckRestriction(firstRunDraft.invalidateAgeCheck)
    const checked = (sportId: string) =>
      JSON.stringify({
        firstLaunchAt: 1000,
        lastStep: 'reveal',
        answers: { sportId, years: 'new', ageGroup: '18-35', ageCheck: 1 },
      })
    sessionStorage.setItem(DRAFT_KEY, checked('basketball'))
    localStorage.setItem(DRAFT_KEY, checked('soccer'))
    await gate.restrict(1000)
    expect(await gate.status(retryAtFor(1000))).toEqual({ restricted: false })
    // Expiry must not write either draft. Restore them through the same
    // adapter as the redirect tab and a second tab with no pending return.
    expect(sessionStorage.getItem(DRAFT_KEY)).toEqual(checked('basketball'))
    expect(localStorage.getItem(DRAFT_KEY)).toEqual(checked('soccer'))
    expect(await createWebDraftStore().load()).toEqual({
      firstLaunchAt: 1000,
      lastStep: 'about',
      answers: { sportId: 'basketball', years: 'new' },
    })
    sessionStorage.removeItem(DRAFT_KEY)
    expect(await createWebDraftStore().load()).toEqual({
      firstLaunchAt: 1000,
      lastStep: 'about',
      answers: { sportId: 'soccer', years: 'new' },
    })
    await firstRunDraft.clear()
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

it('does not erase a new pause from another tab during expiry without Web Locks', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage(), sessionStorage: storage() },
  })
  try {
    const { createWebAgeCheckRestriction } =
      require('../ageCheckRestrictionStorage.web') as typeof import('../ageCheckRestrictionStorage.web')
    const { retryAtFor } =
      require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
    const now = retryAtFor(1000)
    const otherTab = createWebAgeCheckRestriction(async () => {})
    const first = createWebAgeCheckRestriction(async () => {
      await otherTab.restrict(now)
    })
    await first.restrict(1000)
    expect(await first.status(now)).toEqual({ restricted: true, retryAt: retryAtFor(now) })
    const reopened = createWebAgeCheckRestriction(async () => {})
    expect(await reopened.status(now + 1)).toEqual({ restricted: true, retryAt: retryAtFor(now) })
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

it('leaves a newly checked age intact when a second tab resumes after expiry', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const localStorage = storage()
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage: storage() },
  })
  try {
    const { createWebAgeCheckRestriction } =
      require('../ageCheckRestrictionStorage.web') as typeof import('../ageCheckRestrictionStorage.web')
    const { retryAtFor } =
      require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
    const invalidate = jest.fn(async () => {
      localStorage.removeItem(DRAFT_KEY)
    })
    const first = createWebAgeCheckRestriction(invalidate)
    const second = createWebAgeCheckRestriction(invalidate)
    await first.restrict(1000)
    expect((await second.status(2000)).restricted).toBe(true)
    await first.status(retryAtFor(1000))
    const checked = JSON.stringify({
      answers: { ageGroup: '18-35', ageCheck: 1 },
      lastStep: 'reveal',
      firstLaunchAt: 1000,
    })
    localStorage.setItem(DRAFT_KEY, checked)
    expect((await second.status(retryAtFor(1000) + 1)).restricted).toBe(false)
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(DRAFT_KEY)).toBe(checked)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

it('never removes a simultaneous pause between reading and expiring the old timestamp', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const localStorage = storage()
  const { AGE_CHECK_RESTRICTION_KEY } =
    require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
  const { expireWebRestriction, webRestrictionValue } =
    require('../webAgeCheckRecord') as typeof import('../webAgeCheckRecord')
  localStorage.setItem(AGE_CHECK_RESTRICTION_KEY, '1000')
  const set = localStorage.setItem
  localStorage.setItem = (key, value) => {
    set(AGE_CHECK_RESTRICTION_KEY, '5000')
    return set(key, value)
  }
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage: storage() },
  })
  try {
    expect(expireWebRestriction(1000)).toBe(5000)
    expect(webRestrictionValue(AGE_CHECK_RESTRICTION_KEY)).toBe('5000')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

it.each([false, true])(
  'rejects a suspended tab before its delayed storage event (Web Locks %s)',
  async (locks) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
    const localStorage = storage()
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage,
        sessionStorage: storage(),
        navigator: locks
          ? {
              locks: { request: (_name: string, task: () => Promise<unknown>) => task() },
            }
          : {},
      },
    })
    try {
      const { createWebDraftStore } =
        require('../firstRunStorage.web') as typeof import('../firstRunStorage.web')
      const { createWebAgeCheckRestriction } =
        require('../ageCheckRestrictionStorage.web') as typeof import('../ageCheckRestrictionStorage.web')
      const { retryAtFor } =
        require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
      const suspended = createWebDraftStore()
      const active = createWebDraftStore()
      const original = await suspended.save({
        answers: { sportId: 'soccer', ageCheck: 1, ageGroup: '18-35' },
        lastStep: 'reveal',
      })
      const gate = createWebAgeCheckRestriction(active.invalidateAgeCheck)
      await gate.restrict(1000)
      expect(await gate.status(retryAtFor(1000))).toEqual({ restricted: false })
      expect(suspended.ageCheckMatches(original)).toBe(false)
      const reloaded = createWebDraftStore()
      expect((await reloaded.load()).answers.ageGroup).toBeUndefined()
      const fresh = await active.save({
        answers: { ageCheck: 1, ageGroup: '36+' },
        lastStep: 'reveal',
      })
      // Both tabs receive the old pause event after a new check.
      await suspended.invalidateAgeCheck()
      await active.invalidateAgeCheck()
      expect(suspended.current()?.answers).toEqual({ sportId: 'soccer' })
      // Reveal redirects the stale tab to About. Focus and later edits both save.
      await suspended.save({ lastStep: 'about' })
      await suspended.save({ answers: { years: '3+' } })
      expect(suspended.current()?.answers.years).toBe('3+')
      await reloaded.save({ answers: { years: '1-2' } })
      // Reload keeps that tab’s edits but gives it no one else’s age check.
      expect((await createWebDraftStore().load()).answers).toEqual({
        sportId: 'soccer',
        years: '1-2',
      })
      expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!).answers.ageGroup).toBe('36+')
      await reloaded.clear()
      expect(active.ageCheckMatches(fresh)).toBe(true)
      expect((await createWebDraftStore().load()).answers.ageGroup).toBe('36+')
      await gate.restrict(retryAtFor(1000) + 1)
      expect(active.ageCheckMatches(fresh)).toBe(false)
    } finally {
      if (previous) Object.defineProperty(globalThis, 'window', previous)
      else Reflect.deleteProperty(globalThis, 'window')
    }
  }
)

it('never overwrites a fresh check during overlapping expiry without Web Locks', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const localStorage = storage()
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage: storage() },
  })
  try {
    const { createWebDraftStore } =
      require('../firstRunStorage.web') as typeof import('../firstRunStorage.web')
    const { createWebAgeCheckRestriction } =
      require('../ageCheckRestrictionStorage.web') as typeof import('../ageCheckRestrictionStorage.web')
    const { retryAtFor } =
      require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
    const slow = createWebDraftStore()
    const fast = createWebDraftStore()
    const now = retryAtFor(1000)
    const other = createWebAgeCheckRestriction(fast.invalidateAgeCheck)
    let draftWrites = -1
    const delayed = createWebAgeCheckRestriction(async () => {
      // The slow tab already read the active pause when the fast tab finishes.
      await other.status(now)
      await fast.save({
        answers: { sportId: 'soccer', ageGroup: '36+', ageCheck: 1 },
        lastStep: 'reveal',
      })
      const writes = jest.spyOn(localStorage, 'setItem')
      await slow.invalidateAgeCheck()
      draftWrites = writes.mock.calls.length
      writes.mockRestore()
    })
    await slow.save({ answers: { sportId: 'basketball', ageGroup: '18-35', ageCheck: 1 } })
    await delayed.restrict(1000)
    expect(await delayed.status(now)).toEqual({ restricted: false })
    expect(draftWrites).toBe(0)
    expect(slow.current()?.answers.ageGroup).toBeUndefined()
    await slow.save({ lastStep: 'about' })
    await slow.clear()
    expect((await createWebDraftStore().load()).answers).toEqual({
      sportId: 'soccer',
      ageGroup: '36+',
      ageCheck: 1,
    })
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

it.each([
  ['before any pause', false],
  ['after a pause has ended', true],
])('takes a dropped age out of the shared draft a new tab opens, %s', async (_when, paused) => {
  const localStorage = storage()
  const sessionStorage = storage()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage },
  })
  try {
    const { createWebDraftStore } =
      require('../firstRunStorage.web') as typeof import('../firstRunStorage.web')
    const { createWebAgeCheckRestriction } =
      require('../ageCheckRestrictionStorage.web') as typeof import('../ageCheckRestrictionStorage.web')
    const { retryAtFor } =
      require('../ageCheckRestriction') as typeof import('../ageCheckRestriction')
    const store = createWebDraftStore()
    if (paused) {
      const gate = createWebAgeCheckRestriction(store.invalidateAgeCheck)
      await gate.restrict(1000)
      await gate.status(retryAtFor(1000))
    }
    await store.save({
      answers: { sportId: 'soccer', years: 'new', ageGroup: '18-35', ageCheck: 1 },
      lastStep: 'reveal',
    })
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!).answers.ageGroup).toBe('18-35')
    await store.dropAge()
    // Another tab has its own session storage and only the shared draft.
    Object.assign(globalThis.window, { sessionStorage: storage() })
    const opened = await createWebDraftStore().load()
    expect(opened.answers).toEqual({ sportId: 'soccer', years: 'new' })
    expect(opened).toMatchObject({ lastStep: 'reveal', ageDropped: true })
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
