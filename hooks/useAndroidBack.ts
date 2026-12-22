import { useEffect, useLayoutEffect, useRef } from 'react'
import { BackHandler, Platform } from 'react-native'
import { useScreenFocused } from './useScreenFocused'

/**
 * Android's Back button or gesture does `onBack` while this screen is focused. For a screen
 * opened from a tab: tabs keep no history (app/(athlete)/_layout.tsx), so without this
 * Android finds nothing to go back to and closes the app.
 *
 * Android asks the newest handler first, and an open sheet (SystemSheet) has to close before
 * the screen is left. So this registers once per visit, and in a layout effect: a screen can
 * arrive with a sheet already open, and the sheet registers in an effect, which runs later.
 */
export function useAndroidBack(onBack: () => void): void {
  const focused = useScreenFocused()
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  })
  useLayoutEffect(() => {
    if (!focused || Platform.OS !== 'android') return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current()
      return true
    })
    return () => back.remove()
  }, [focused])
}
