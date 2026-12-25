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

const tap = (style: Haptics.ImpactFeedbackStyle) => {
  Haptics.impactAsync(style).catch(() => {})
}

/** One tooth of the workout clock's wheel. Android's own clock tick, since its impacts are coarse. */
export function wheelTick(): void {
  if (Platform.OS === 'ios') Haptics.selectionAsync().catch(() => {})
  if (Platform.OS === 'android') {
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick).catch(() => {})
  }
}

/** The wheel met its end. */
export function wheelEnd(): void {
  if (Platform.OS !== 'web') tap(Haptics.ImpactFeedbackStyle.Rigid)
}

/** The wheel went into overtime: a double click, the ratchet catching. */
export function wheelOvertime(): void {
  if (Platform.OS === 'web') return
  tap(Haptics.ImpactFeedbackStyle.Medium)
  setTimeout(() => tap(Haptics.ImpactFeedbackStyle.Medium), 75)
}
