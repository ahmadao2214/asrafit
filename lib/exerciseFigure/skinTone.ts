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

/**
 * Radio-group keys on web: the arrows move the choice to the neighbouring tone (wrapping),
 * as a native radio group does. Any other key returns null.
 */
export function skinToneForKey(current: SkinTone, key: string): SkinTone | null {
  const step =
    key === 'ArrowRight' || key === 'ArrowDown'
      ? 1
      : key === 'ArrowLeft' || key === 'ArrowUp'
        ? -1
        : 0
  if (step === 0) return null
  const index = SKIN_TONES.indexOf(current)
  return SKIN_TONES[(index + step + SKIN_TONES.length) % SKIN_TONES.length]
}

export interface SkinToneStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

export const SKIN_TONE_KEY_PREFIX = 'figure-skin-tone.'

/**
 * How a choice ended. `saved`: on the device. `failed`: shown now but not kept, so it
 * won't survive a relaunch. `superseded`: a later choice or a change of athlete took over,
 * so this result says nothing about what is on screen.
 */
export type SkinToneSaveResult = 'saved' | 'failed' | 'superseded'

/**
 * Keeps each athlete's tone on the device and tells listeners which tone the signed-in
 * athlete's figure uses. `bind` switches athletes; anyone without a saved choice gets B.
 * Writes run one at a time in the order they were chosen, so the last tap is what lands
 * on the device, and a write never rejects: its result says whether it was kept.
 *
 * `saveFailed` says the signed-in athlete's latest choice is on screen but not on the
 * device. It lives here, not in a screen, so it outlasts closing the sheet and leaving
 * Settings; a later choice that is kept clears it, and a change of athlete forgets it.
 */
export function createSkinToneStore(storage: SkinToneStorage) {
  let athleteId: string | null = null
  let tone: SkinTone = DEFAULT_SKIN_TONE
  let failed = false
  let loadToken = 0
  let choiceToken = 0
  let writes: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of listeners) listener()
  }
  const setCurrent = (next: SkinTone) => {
    if (tone === next) return
    tone = next
    emit()
  }
  const setFailed = (next: boolean) => {
    if (failed === next) return
    failed = next
    emit()
  }
  const keyFor = (id: string) => SKIN_TONE_KEY_PREFIX + id
  const choose = async (next: SkinTone): Promise<SkinToneSaveResult> => {
    loadToken++
    const token = ++choiceToken
    setCurrent(next)
    const id = athleteId
    // nobody signed in: nothing to keep, and nothing was promised
    if (id === null) return 'saved'
    const write = writes.then(async () => {
      if (next === DEFAULT_SKIN_TONE) await storage.removeItem(keyFor(id))
      else await storage.setItem(keyFor(id), next)
    })
    // a failed write never blocks the ones queued after it
    writes = write.catch(() => undefined)
    let ok = true
    try {
      await write
    } catch {
      ok = false
    }
    if (token !== choiceToken || id !== athleteId) return 'superseded'
    setFailed(!ok)
    return ok ? 'saved' : 'failed'
  }

  return {
    get: (): SkinTone => tone,
    /** The signed-in athlete's latest choice is shown but couldn't be kept on the device. */
    saveFailed: (): boolean => failed,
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
      // an earlier athlete's pending write can no longer speak for this one
      choiceToken++
      const token = ++loadToken
      setFailed(false)
      setCurrent(DEFAULT_SKIN_TONE)
      if (id === null) return
      let saved: string | null = null
      try {
        // queued after any pending write, so a quick switch back reads the last choice
        await writes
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
