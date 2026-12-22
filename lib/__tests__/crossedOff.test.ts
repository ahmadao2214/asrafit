import { createCrossedOffStore } from '../crossedOff'

const memory = () => {
  const kept = new Map<string, string>()
  return {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
  }
}

describe('the last workout crossed off', () => {
  it('is remembered for each athlete on the device', async () => {
    const store = createCrossedOffStore(memory())
    await store.write('ana', 's1')
    expect([await store.read('ana'), await store.read('ben')]).toEqual(['s1', null])
  })

  it('says it does not know when the device storage fails, and never throws', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const broken = createCrossedOffStore({
        getItem: () => Promise.reject(new Error('locked')),
        setItem: () => Promise.reject(new Error('locked')),
      })
      await broken.write('ana', 's1')
      expect(await broken.read('ana')).toBe('unknown')
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })
})
