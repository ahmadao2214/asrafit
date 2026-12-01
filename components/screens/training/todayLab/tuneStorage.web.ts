/** The Poster tuning settings, kept across reloads (dev lab only). Web: localStorage. */
const KEY = 'today-lab-poster-settings'

export async function loadTuneSettings(): Promise<string | null> {
  try {
    return window.localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export async function saveTuneSettings(value: string): Promise<void> {
  try {
    window.localStorage.setItem(KEY, value)
  } catch {
    // Private mode or blocked storage: the settings just don't persist.
  }
}
