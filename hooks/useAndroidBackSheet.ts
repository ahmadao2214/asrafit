import { useEffect, useRef } from 'react'
import { BackHandler, Platform } from 'react-native'

/** How to close each open sheet, the newest last. */
const openSheets: (() => void)[] = []

/**
 * Android asks the newest listener first, and a screen listens again each time it gains focus,
 * which can be after a sheet opened over it. So every listener closes an open sheet before
 * anything else, and the order they registered in doesn't matter.
 */
export function listenForBack(onBack: () => void): () => void {
  const listener = BackHandler.addEventListener('hardwareBackPress', () => {
    const top = openSheets.at(-1) ?? onBack
    top()
    return true
  })
  return () => listener.remove()
}

/**
 * Android's Back closes this sheet while it is open. Not tied to a screen's focus: a sheet draws
 * over the whole app, so it stays in front when the screen under it changes.
 */
export function useAndroidBackSheet(open: boolean, onClose: () => void): void {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    if (!open || Platform.OS !== 'android') return
    const close = () => latest.current()
    openSheets.push(close)
    const stop = listenForBack(close)
    return () => {
      openSheets.splice(openSheets.indexOf(close), 1)
      stop()
    }
  }, [open])
}
