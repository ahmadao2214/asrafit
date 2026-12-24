import { Platform } from 'react-native'
import * as Haptics from 'expo-haptics'

/**
 * A light tap when the athlete selects something, such as a First Run choice, a
 * tab, or a workout lifted to move it. iOS only: Android's light impact is
 * coarse, and web has none. Never throws; a missing haptic engine just means
 * no tap.
 */
export function selectionFeedback(): void {
  if (Platform.OS !== 'ios') return
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
}

/** One firm knock when two things meet, such as the fists at the end of a workout. */
export function hitFeedback(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {})
}
