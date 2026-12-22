import { createDraftStore } from '../firstRunDraft'
import {
  claimFirstRunGender,
  clearFirstRunGender,
  getFirstRunGender,
  setFirstRunGender,
  subscribeFirstRunGender,
} from '../firstRunGender'

beforeEach(() => clearFirstRunGender())

describe('the First Run gender', () => {
  it('starts unanswered, holds the last answer, and clears', () => {
    expect(getFirstRunGender()).toBeUndefined()
    setFirstRunGender('male')
    setFirstRunGender('female')
    expect(getFirstRunGender()).toBe('female')
    clearFirstRunGender()
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('keeps Prefer not to say as an answer, apart from none', () => {
    setFirstRunGender('prefer_not_to_say')
    expect(getFirstRunGender()).toBe('prefer_not_to_say')
  })

  it('tells its listeners about each change, until they leave', () => {
    const seen: unknown[] = []
    const leave = subscribeFirstRunGender(() => seen.push(getFirstRunGender()))
    setFirstRunGender('female')
    setFirstRunGender('female')
    clearFirstRunGender()
    leave()
    setFirstRunGender('male')
    expect(seen).toEqual(['female', undefined])
  })

  it('goes with the first account to sign in, and never to another', () => {
    claimFirstRunGender(null)
    setFirstRunGender('female')
    claimFirstRunGender('ann')
    claimFirstRunGender('ann')
    expect(getFirstRunGender()).toBe('female')
    claimFirstRunGender('ben')
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('goes when its account signs out', () => {
    claimFirstRunGender('ann')
    setFirstRunGender('male')
    claimFirstRunGender(null)
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('is cleared for its own account, not by another’s late save', () => {
    claimFirstRunGender('ben')
    setFirstRunGender('male')
    clearFirstRunGender('ann')
    clearFirstRunGender(null)
    expect(getFirstRunGender()).toBe('male')
    clearFirstRunGender('ben')
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('is never written to the device, or to a log', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation(() => {})
    )
    const written: string[] = []
    const store = createDraftStore(
      {
        getItem: async () => null,
        setItem: async (key: string, value: string) => {
          written.push(key, value)
        },
        removeItem: async () => {},
      },
      () => 1000
    )
    await store.load('ann')
    claimFirstRunGender('ann')
    setFirstRunGender('female')
    await store.save({ answers: { sportId: 'soccer', trainingDays: [1, 3, 5] }, lastStep: 'about' })
    expect(written.length).toBeGreaterThan(0)
    expect(written.join(' ')).not.toMatch(/gender|female/i)
    expect(JSON.stringify(store.current())).not.toMatch(/gender|female/i)
    expect(logs.flatMap((log) => log.mock.calls)).toEqual([])
    for (const log of logs) log.mockRestore()
  })
})
