import { createWhatsNewStore, WHATS_NEW, WHATS_NEW_KEY, whatsNewDays } from '../whatsNew'

const entry = (id: string, date: string) => ({ id, date, title: id, line: id })

/** A device's storage, with what it had from an earlier version. */
function device(stored: string | null = null) {
  const kept = new Map<string, string>()
  if (stored !== null) kept.set(WHATS_NEW_KEY, stored)
  return {
    kept,
    storage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    },
  }
}

describe('the list', () => {
  it('is newest first, with real days, its own ids, and words in every entry', () => {
    const dates = WHATS_NEW.map(({ date }) => date)
    expect(dates).toEqual([...dates].sort().reverse())
    const isDay = (date: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      new Date(`${date}T00:00:00Z`).toISOString().startsWith(date)
    expect(dates.filter((date) => !isDay(date))).toEqual([])
    expect(new Set(WHATS_NEW.map(({ id }) => id)).size).toBe(WHATS_NEW.length)
    expect(WHATS_NEW.filter(({ title, line }) => !title.trim() || !line.trim())).toEqual([])
  })

  it('groups a day under one date, and says the year once it is another one', () => {
    const entries = [entry('b', '2027-01-02'), entry('a', '2026-12-22'), entry('0', '2026-12-22')]
    const days = whatsNewDays(new Date(2027, 0, 5), entries)
    expect(days.map(({ label }) => label)).toEqual(['Jan 2', 'Dec 22, 2026'])
    expect(days[1].entries.map(({ id }) => id)).toEqual(['a', '0'])
  })
})

describe('the dot', () => {
  it('stays off for a new athlete, and on the update that adds the list', () => {
    const { kept, storage } = device()
    expect(createWhatsNewStore(storage, ['one']).hasNew()).toBe(false)
    // The next update's entry is then new, though the list was never opened
    expect(kept.get(WHATS_NEW_KEY)).toBe('one')
    expect(createWhatsNewStore(storage, ['two', 'one']).hasNew()).toBe(true)
  })

  it('shows until the list is opened, and stays away after a restart', () => {
    const { storage } = device('one')
    const store = createWhatsNewStore(storage, ['two', 'one'])
    const changed = jest.fn()
    store.subscribe(changed)
    expect(store.hasNew()).toBe(true)
    // Not opened: still there next time
    expect(createWhatsNewStore(storage, ['two', 'one']).hasNew()).toBe(true)
    store.open()
    store.open()
    expect(store.hasNew()).toBe(false)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(createWhatsNewStore(storage, ['two', 'one']).hasNew()).toBe(false)
  })

  it('stays off through an update that is rolled back and comes again', () => {
    const { storage } = device('two')
    const rolledBack = createWhatsNewStore(storage, ['one'])
    expect(rolledBack.hasNew()).toBe(false)
    rolledBack.open()
    expect(createWhatsNewStore(storage, ['two', 'one']).hasNew()).toBe(false)
  })

  it('shows none when the device can’t be read, and clears when it can’t be written', () => {
    const fail = () => {
      throw new Error('storage')
    }
    expect(createWhatsNewStore({ getItem: fail, setItem: fail }, ['two', 'one']).hasNew()).toBe(
      false
    )
    const store = createWhatsNewStore({ getItem: () => 'one', setItem: fail }, ['two', 'one'])
    expect(store.hasNew()).toBe(true)
    store.open()
    expect(store.hasNew()).toBe(false)
  })
})
