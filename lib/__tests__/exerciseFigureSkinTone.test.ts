import { chalkPalette } from '../exerciseFigure/chalk/palette'
import { hexRgb } from '../exerciseFigure/palette'
import {
  createSkinToneStore,
  DEFAULT_SKIN_TONE,
  SKIN_TONE_KEY_PREFIX,
  SKIN_TONES,
  skinToneHexes,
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
})
