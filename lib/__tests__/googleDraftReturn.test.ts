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

it('clears checked ages in both web drafts without overwriting either training plan', async () => {
  const localStorage = storage()
  const sessionStorage = storage()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, sessionStorage },
  })
  try {
    const { firstRunDraft } =
      require('../firstRunStorage.web') as typeof import('../firstRunStorage.web')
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
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toEqual({
      firstLaunchAt: 1000,
      lastStep: 'about',
      answers: { sportId: 'basketball', years: 'new' },
    })
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!)).toEqual({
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
