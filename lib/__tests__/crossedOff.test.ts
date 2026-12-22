import { createCrossedOffStore } from '../crossedOff'

const memory = () => {
  const kept = new Map<string, string>()
  return {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
  }
}

describe('the workouts crossed off', () => {
  it('are remembered for each athlete on the device, after the app closes too', async () => {
    const device = memory()
    await createCrossedOffStore(device).write('ana', ['s1', 's2'])
    const reopened = createCrossedOffStore(device)
    expect([await reopened.read('ana'), await reopened.read('ben')]).toEqual([['s1', 's2'], []])
  })

  it('hold until the app closes when the device will not save them', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const store = createCrossedOffStore({
        getItem: async () => null,
        setItem: () => Promise.reject(new Error('full')),
      })
      await store.write('ana', ['s1'])
      expect(await store.read('ana')).toEqual(['s1'])
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('are unknown when the device cannot be read, and none when it kept something else', async () => {
    const locked = createCrossedOffStore({
      getItem: () => Promise.reject(new Error('locked')),
      setItem: async () => {},
    })
    expect(await locked.read('ana')).toBe('unknown')
    for (const value of ['s1', '{}', 'null']) {
      const store = createCrossedOffStore({ getItem: async () => value, setItem: async () => {} })
      expect(await store.read('ana')).toEqual([])
    }
  })
})
