import * as SecureStore from 'expo-secure-store'

/** The Poster tuning settings, kept across reloads (dev lab only). iOS and Android: SecureStore. */
const KEY = 'today-lab-poster-settings'

export async function loadTuneSettings(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY)
  } catch {
    return null
  }
}

export async function saveTuneSettings(value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, value)
  } catch {
    // A lab convenience: losing it costs one tap on a preset.
  }
}
