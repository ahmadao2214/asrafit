import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import { listenForBack } from './useAndroidBackSheet'
import { useScreenFocused } from './useScreenFocused'

/**
 * Android's Back button or gesture does `onBack` while this screen is focused and no sheet is
 * open. For a screen opened from a tab: tabs keep no history (app/(athlete)/_layout.tsx), so
 * without this Android finds nothing to go back to and closes the app.
 */
export function useAndroidBack(onBack: () => void): void {
  const focused = useScreenFocused()
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  })
  useEffect(() => {
    if (!focused || Platform.OS !== 'android') return
    return listenForBack(() => latest.current())
  }, [focused])
}
