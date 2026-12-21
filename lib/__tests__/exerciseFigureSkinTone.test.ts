import { chalkPalette } from '../exerciseFigure/chalk/palette'
import { hexRgb } from '../exerciseFigure/palette'
import {
  createSkinToneStore,
  DEFAULT_SKIN_TONE,
  SKIN_TONE_KEY_PREFIX,
  SKIN_TONES,
  skinToneHexes,
  skinToneForKey,
  skinToneLabel,
  type SkinToneStorage,
} from '../exerciseFigure/skinTone'
import { channels as oklab } from '../oklch'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const storage: SkinToneStorage = {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value)
    },
    removeItem: async (key) => {
      data.delete(key)
    },
  }
  return { data, storage }
}

// The palette ends with the six athlete colors, hatch, trim and sole; skin shadow and light lead.
function skinFloats(palette: Float32Array) {
  const start = palette.length - 9 * 4
  return Array.from(palette.slice(start, start + 8)).filter((_, i) => i % 4 !== 3)
}

describe('figure skin tones', () => {
  it('offers five tones, lightest first, with B the default', () => {
    expect(SKIN_TONES).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(DEFAULT_SKIN_TONE).toBe('b')
    expect(SKIN_TONES.map(skinToneLabel)).toEqual([
      'Light',
      'Medium light',
      'Medium',
      'Medium dark',
      'Dark',
    ])
  })

  it('keeps B on the approved OKLCH pair (within 8-bit rounding)', () => {
    const [shadow, light] = skinToneHexes('b').map(oklab)
    const near = (got: { l: number; c: number; h: number }, l: number, c: number, h: number) =>
      Math.abs(got.l - l) < 0.005 && Math.abs(got.c - c) < 0.005 && Math.abs(got.h - h) < 1.5
    expect({
      light: near(light, 0.84, 0.07, 58),
      shadow: near(shadow, 0.72, 0.078, 46),
    }).toEqual({
      light: true,
      shadow: true,
    })
  })

  it('gets darker tone by tone, with each shadow darker than its light', () => {
    const lights = SKIN_TONES.map((t) => oklab(skinToneHexes(t)[1]).l)
    for (let i = 1; i < lights.length; i++) expect(lights[i]).toBeLessThan(lights[i - 1])
    for (const tone of SKIN_TONES) {
      const [shadow, light] = skinToneHexes(tone).map((hex) => oklab(hex).l)
      expect({ tone, darker: shadow < light }).toEqual({ tone, darker: true })
    }
  })

  it('draws the default tone unless another is passed, on both boards', () => {
    for (const scheme of ['chalkboard', 'whiteboard'] as const) {
      const fallback = skinFloats(chalkPalette('back_squat', 'basketball', scheme))
      const b = skinToneHexes('b').flatMap(hexRgb)
      expect(fallback.map((v) => v.toFixed(4))).toEqual(b.map((v) => v.toFixed(4)))
      const e = skinFloats(chalkPalette('back_squat', 'basketball', scheme, 'e'))
      expect(e.map((v) => v.toFixed(4))).toEqual(
        skinToneHexes('e')
          .flatMap(hexRgb)
          .map((v) => v.toFixed(4))
      )
    }
  })

  it('keeps the tone when the sport changes', () => {
    const a = skinFloats(chalkPalette('back_squat', 'basketball', 'chalkboard', 'd'))
    const b = skinFloats(chalkPalette('back_squat', 'soccer', 'whiteboard', 'd'))
    expect(a).toEqual(b)
  })
})

describe('createSkinToneStore', () => {
  it('starts on B for an athlete who never chose', async () => {
    const { storage } = memoryStorage()
    const store = createSkinToneStore(storage)
    await store.bind('athlete1')
    expect(store.get()).toBe('b')
  })

  it('saves a choice per athlete and loads it again on the next launch', async () => {
    const { storage, data } = memoryStorage()
    const first = createSkinToneStore(storage)
    await first.bind('athlete1')
    await first.choose('d')
    expect(data.get(SKIN_TONE_KEY_PREFIX + 'athlete1')).toBe('d')

    const relaunch = createSkinToneStore(storage)
    await relaunch.bind('athlete1')
    expect(relaunch.get()).toBe('d')
  })

  it('never shows one athlete’s tone to another', async () => {
    const { storage } = memoryStorage({
      [SKIN_TONE_KEY_PREFIX + 'athlete1']: 'e',
    })
    const store = createSkinToneStore(storage)
    await store.bind('athlete1')
    expect(store.get()).toBe('e')
    await store.bind('athlete2')
    expect(store.get()).toBe('b')
    await store.bind(null)
    expect(store.get()).toBe('b')
  })

  it('reset restores B and forgets the saved choice', async () => {
    const { storage, data } = memoryStorage()
    const store = createSkinToneStore(storage)
    await store.bind('athlete1')
    await store.choose('a')
    await store.reset()
    expect(store.get()).toBe('b')
    expect(data.has(SKIN_TONE_KEY_PREFIX + 'athlete1')).toBe(false)
  })

  it('ignores an unknown saved value and a failed read', async () => {
    const bad = createSkinToneStore(
      memoryStorage({ [SKIN_TONE_KEY_PREFIX + 'x']: 'purple' }).storage
    )
    await bad.bind('x')
    expect(bad.get()).toBe('b')
    const failing = createSkinToneStore({
      getItem: () => Promise.reject(new Error('locked')),
      setItem: async () => {},
      removeItem: async () => {},
    })
    await failing.bind('x')
    expect(failing.get()).toBe('b')
  })

  it('a choice made while loading wins over the late read', async () => {
    let release: (value: string | null) => void = () => {}
    const store = createSkinToneStore({
      getItem: () => new Promise((resolve) => (release = resolve)),
      setItem: async () => {},
      removeItem: async () => {},
    })
    const loading = store.bind('athlete1')
    await store.choose('c')
    release('e')
    await loading
    expect(store.get()).toBe('c')
  })

  it('notifies listeners on change', async () => {
    const store = createSkinToneStore(memoryStorage().storage)
    const seen: string[] = []
    const off = store.subscribe(() => seen.push(store.get()))
    await store.bind('athlete1')
    await store.choose('d')
    off()
    await store.choose('a')
    expect(seen).toEqual(['d'])
  })

  it('reports a failed write without rejecting, and keeps the tone on screen', async () => {
    const store = createSkinToneStore({
      getItem: async () => null,
      setItem: () => Promise.reject(new Error('quota')),
      removeItem: () => Promise.reject(new Error('locked')),
    })
    await store.bind('athlete1')
    await expect(store.choose('d')).resolves.toBe('failed')
    expect(store.get()).toBe('d')
    await expect(store.reset()).resolves.toBe('failed')
    expect(store.get()).toBe('b')
  })

  it('a failed write does not block the next one', async () => {
    const { data, storage } = memoryStorage()
    let fail = true
    const store = createSkinToneStore({
      ...storage,
      setItem: (key, value) =>
        fail ? Promise.reject(new Error('busy')) : storage.setItem(key, value),
    })
    await store.bind('athlete1')
    expect(await store.choose('c')).toBe('failed')
    fail = false
    expect(await store.choose('e')).toBe('saved')
    expect(data.get(SKIN_TONE_KEY_PREFIX + 'athlete1')).toBe('e')
  })

  it('keeps the last of several rapid taps, on screen and on the device', async () => {
    const { data, storage } = memoryStorage()
    const pending: Array<() => void> = []
    const store = createSkinToneStore({
      ...storage,
      // each write waits to be released, so later taps queue behind it
      setItem: (key, value) =>
        new Promise<void>((resolve) =>
          pending.push(() => {
            data.set(key, value)
            resolve()
          })
        ),
    })
    await store.bind('athlete1')
    const first = store.choose('a')
    const second = store.choose('d')
    const third = store.choose('e')
    expect(store.get()).toBe('e')
    for (let i = 0; i < 3; i++) {
      while (pending.length === 0) await Promise.resolve()
      pending.shift()?.()
    }
    expect(await Promise.all([first, second, third])).toEqual(['superseded', 'superseded', 'saved'])
    expect(store.get()).toBe('e')
    expect(data.get(SKIN_TONE_KEY_PREFIX + 'athlete1')).toBe('e')
  })

  it('a write that fails after a change of athlete never speaks for the new one', async () => {
    let reject: (error: Error) => void = () => {}
    const store = createSkinToneStore({
      getItem: async () => null,
      setItem: () => new Promise<void>((_, fail) => (reject = fail)),
      removeItem: async () => {},
    })
    await store.bind('athlete1')
    const choice = store.choose('d')
    await Promise.resolve()
    await Promise.resolve()
    const switching = store.bind('athlete2')
    reject(new Error('locked'))
    expect(await choice).toBe('superseded')
    await switching
    expect(store.get()).toBe('b')
  })

  it('keeps a failed save on the store after the choice resolves, until a retry is kept', async () => {
    const { data, storage } = memoryStorage()
    let fail = true
    const store = createSkinToneStore({
      ...storage,
      setItem: (key, value) =>
        fail ? Promise.reject(new Error('quota')) : storage.setItem(key, value),
    })
    await store.bind('athlete1')
    expect(store.saveFailed()).toBe(false)
    const seen: boolean[] = []
    store.subscribe(() => seen.push(store.saveFailed()))
    expect(await store.choose('e')).toBe('failed')
    // nobody has to be listening when it fails (the sheet closed, or Settings left)
    expect(store.saveFailed()).toBe(true)
    expect(store.get()).toBe('e')
    // a failed retry keeps it, a kept one clears it
    expect(await store.choose('d')).toBe('failed')
    expect(store.saveFailed()).toBe(true)
    fail = false
    expect(await store.choose('e')).toBe('saved')
    expect(store.saveFailed()).toBe(false)
    expect(data.get(SKIN_TONE_KEY_PREFIX + 'athlete1')).toBe('e')
    expect(seen.filter((v, i) => v !== seen[i - 1])).toEqual([false, true, false])
  })

  it('a kept reset also clears a failed save', async () => {
    let fail = true
    const store = createSkinToneStore({
      getItem: async () => null,
      setItem: () => (fail ? Promise.reject(new Error('quota')) : Promise.resolve()),
      removeItem: async () => {},
    })
    await store.bind('athlete1')
    await store.choose('c')
    expect(store.saveFailed()).toBe(true)
    fail = false
    expect(await store.reset()).toBe('saved')
    expect(store.saveFailed()).toBe(false)
  })

  it('only the latest choice says whether the save failed', async () => {
    const pending: Array<{ ok: boolean; settle: () => void }> = []
    const store = createSkinToneStore({
      getItem: async () => null,
      setItem: (_key, value) =>
        new Promise<void>((resolve, reject) =>
          pending.push({
            ok: value !== 'a',
            settle: () => (value === 'a' ? reject(new Error('busy')) : resolve()),
          })
        ),
      removeItem: async () => {},
    })
    await store.bind('athlete1')
    const first = store.choose('a')
    const second = store.choose('d')
    for (let i = 0; i < 2; i++) {
      while (pending.length === 0) await Promise.resolve()
      pending.shift()?.settle()
    }
    expect(await Promise.all([first, second])).toEqual(['superseded', 'saved'])
    // the earlier tap failed, but the tone on screen was kept: nothing to report
    expect(store.saveFailed()).toBe(false)
  })

  it("never shows one athlete's failed save to another", async () => {
    let failFor: string | null = 'athlete1'
    const { storage } = memoryStorage()
    const store = createSkinToneStore({
      ...storage,
      setItem: (key, value) =>
        key === SKIN_TONE_KEY_PREFIX + failFor
          ? Promise.reject(new Error('quota'))
          : storage.setItem(key, value),
    })
    await store.bind('athlete1')
    await store.choose('e')
    expect(store.saveFailed()).toBe(true)
    await store.bind('athlete2')
    expect(store.saveFailed()).toBe(false)
    expect(store.get()).toBe('b')
    await store.bind(null)
    expect(store.saveFailed()).toBe(false)
    // back to the first athlete: the tone on the device is what shows, so nothing failed
    failFor = null
    await store.bind('athlete1')
    expect(store.saveFailed()).toBe(false)
    expect(store.get()).toBe('b')
  })

  it('a failure that lands after a change of athlete does not flag the new one', async () => {
    let reject: (error: Error) => void = () => {}
    const store = createSkinToneStore({
      getItem: async () => null,
      setItem: () => new Promise<void>((_, fail) => (reject = fail)),
      removeItem: async () => {},
    })
    await store.bind('athlete1')
    const choice = store.choose('d')
    await Promise.resolve()
    await Promise.resolve()
    const switching = store.bind('athlete2')
    reject(new Error('locked'))
    expect(await choice).toBe('superseded')
    await switching
    expect(store.saveFailed()).toBe(false)
  })

  it('arrow keys move the choice to the neighbouring tone, wrapping at the ends', () => {
    expect(skinToneForKey('b', 'ArrowRight')).toBe('c')
    expect(skinToneForKey('b', 'ArrowDown')).toBe('c')
    expect(skinToneForKey('b', 'ArrowLeft')).toBe('a')
    expect(skinToneForKey('a', 'ArrowUp')).toBe('e')
    expect(skinToneForKey('e', 'ArrowRight')).toBe('a')
    expect(skinToneForKey('b', 'Tab')).toBeNull()
    expect(skinToneForKey('b', ' ')).toBeNull()
  })
})
