/**
 * Which board the app is drawn on (#261). A display preference of this device, not of
 * an athlete: it also covers the signed-out screens, and is never sent anywhere.
 */
export const APPEARANCES = ['system', 'whiteboard', 'chalkboard'] as const
export type Appearance = (typeof APPEARANCES)[number]

export const DEFAULT_APPEARANCE: Appearance = 'system'

export const APPEARANCE_COPY: Record<Appearance, { label: string; supporting: string }> = {
  system: { label: 'Use device', supporting: 'Matches your device’s light or dark setting' },
  whiteboard: { label: 'Whiteboard', supporting: 'Always light' },
  chalkboard: { label: 'Chalkboard', supporting: 'Always dark' },
}

export function isAppearance(value: unknown): value is Appearance {
  return typeof value === 'string' && (APPEARANCES as readonly string[]).includes(value)
}

/** Light or dark for the whole app: the athlete's choice, or the device's scheme. */
export function resolveColorScheme(
  appearance: Appearance,
  deviceScheme: string | null | undefined
): 'light' | 'dark' {
  if (appearance === 'whiteboard') return 'light'
  if (appearance === 'chalkboard') return 'dark'
  return deviceScheme === 'dark' ? 'dark' : 'light'
}

export const APPEARANCE_KEY = 'appearance'

/** Synchronous, so the first render already has the saved board and never flashes the other. */
export interface AppearanceStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * Holds the choice in memory and keeps it on the device. Storage that can't be read
 * means the device's own setting; a choice that can't be written still applies until
 * the app closes, and `saveFailed` says so.
 */
export function createAppearanceStore(storage: AppearanceStorage) {
  const load = (): Appearance => {
    try {
      const saved = storage.getItem(APPEARANCE_KEY)
      return isAppearance(saved) ? saved : DEFAULT_APPEARANCE
    } catch {
      return DEFAULT_APPEARANCE
    }
  }
  let appearance = load()
  let failed = false
  const listeners = new Set<() => void>()

  return {
    get: (): Appearance => appearance,
    /** The latest choice is on screen but couldn't be kept on the device. */
    saveFailed: (): boolean => failed,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    choose(next: Appearance): void {
      appearance = next
      try {
        storage.setItem(APPEARANCE_KEY, next)
        failed = false
      } catch {
        failed = true
      }
      for (const listener of listeners) listener()
    },
  }
}
