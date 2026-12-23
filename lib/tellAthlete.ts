import { Alert, Platform } from 'react-native'

/**
 * Tell the athlete about a failure that has no screen left to show it on.
 * `Alert.alert` does nothing on react-native-web, so the web uses the
 * browser's own dialog.
 */
export function tellAthlete(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`${title}\n\n${message}`)
    }
    return
  }
  Alert.alert(title, message)
}
