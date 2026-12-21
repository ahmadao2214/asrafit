import { maxChroma, oklchToHex } from '../oklch'

/**
 * The exercise figure's skin tone (#250): five tones, lightest first, in the familiar
 * emoji order. B (Warm skin, the approved art direction) is the second and the default.
 * A display preference only: it is kept on the device per athlete, never inferred from
 * profile data, and never sent to analytics.
 */
export const SKIN_TONES = ['a', 'b', 'c', 'd', 'e'] as const
export type SkinTone = (typeof SKIN_TONES)[number]

export const DEFAULT_SKIN_TONE: SkinTone = 'b'

interface Oklch {
  l: number
  c: number
  h: number
}

interface SkinToneSpec {
  /** Descriptive accessible name. */
  label: string
  light: Oklch
  shadow: Oklch
}

// Each tone tunes its light and shadow together. B is the approved pair; the others keep
// its warm highlight and rosy shadow (shadow ~0.12 L darker, hue ~12° redder).
export const SKIN_TONE_SPECS: Record<SkinTone, SkinToneSpec> = {
  a: {
    label: 'Light',
    light: { l: 0.9, c: 0.045, h: 62 },
    shadow: { l: 0.78, c: 0.058, h: 50 },
  },
  b: {
    label: 'Medium light',
    light: { l: 0.84, c: 0.07, h: 58 },
    shadow: { l: 0.72, c: 0.078, h: 46 },
  },
  c: {
    label: 'Medium',
    light: { l: 0.74, c: 0.085, h: 60 },
    shadow: { l: 0.62, c: 0.088, h: 48 },
  },
  d: {
    label: 'Medium dark',
    light: { l: 0.62, c: 0.08, h: 55 },
    shadow: { l: 0.5, c: 0.08, h: 44 },
  },
  e: {
    label: 'Dark',
    light: { l: 0.5, c: 0.065, h: 50 },
    shadow: { l: 0.39, c: 0.062, h: 40 },
  },
}

export function isSkinTone(value: unknown): value is SkinTone {
  return typeof value === 'string' && (SKIN_TONES as readonly string[]).includes(value)
}

export function skinToneLabel(tone: SkinTone): string {
  return SKIN_TONE_SPECS[tone].label
}

function hex({ l, c, h }: Oklch): string {
  return oklchToHex(l, Math.min(c, maxChroma(l, h)), h)
}

/** The tone's [shadow, light] colors as sRGB hex, in the shader's Palette order. */
export function skinToneHexes(tone: SkinTone): readonly [string, string] {
  const spec = SKIN_TONE_SPECS[tone]
  return [hex(spec.shadow), hex(spec.light)]
}

export interface SkinToneStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

export const SKIN_TONE_KEY_PREFIX = 'figure-skin-tone.'

/**
 * Keeps each athlete's tone on the device and tells listeners which tone the signed-in
 * athlete's figure uses. `bind` switches athletes; anyone without a saved choice gets B.
 */
export function createSkinToneStore(storage: SkinToneStorage) {
  let athleteId: string | null = null
  let tone: SkinTone = DEFAULT_SKIN_TONE
  let loadToken = 0
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of listeners) listener()
  }
  const setCurrent = (next: SkinTone) => {
    if (tone === next) return
    tone = next
    emit()
  }
  const keyFor = (id: string) => SKIN_TONE_KEY_PREFIX + id
  const choose = async (next: SkinTone): Promise<void> => {
    loadToken++
    setCurrent(next)
    if (athleteId === null) return
    if (next === DEFAULT_SKIN_TONE) await storage.removeItem(keyFor(athleteId))
    else await storage.setItem(keyFor(athleteId), next)
  }

  return {
    get: (): SkinTone => tone,
    athlete: (): string | null => athleteId,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** Switch to an athlete (or none) and load their saved tone. */
    async bind(id: string | null): Promise<void> {
      if (id === athleteId) return
      athleteId = id
      const token = ++loadToken
      setCurrent(DEFAULT_SKIN_TONE)
      if (id === null) return
      let saved: string | null = null
      try {
        saved = await storage.getItem(keyFor(id))
      } catch {
        saved = null
      }
      // a later bind or a choice made while loading wins
      if (token !== loadToken) return
      setCurrent(isSkinTone(saved) ? saved : DEFAULT_SKIN_TONE)
    },
    choose,
    /** Back to B, and forget the saved choice. */
    reset: () => choose(DEFAULT_SKIN_TONE),
  }
}

export type SkinToneStore = ReturnType<typeof createSkinToneStore>
