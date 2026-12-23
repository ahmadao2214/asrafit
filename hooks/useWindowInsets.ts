import { createContext, useContext } from 'react'
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context'

/** What the offline line takes from the top of the window (components/OfflineFrame.tsx). */
export interface OfflineLineSpace {
  /** Its height, the status bar included. */
  height: number
  /** The window's own insets. The screens below the line get a top inset of 0. */
  insets: EdgeInsets
}

/** Null while the line is hidden. */
export const OfflineLineSpaceContext = createContext<OfflineLineSpace | null>(null)

/** The insets for something that covers the whole window (a modal, a sheet), the line included. */
export function useWindowInsets(): EdgeInsets {
  const insets = useSafeAreaInsets()
  return useContext(OfflineLineSpaceContext)?.insets ?? insets
}

/**
 * `keyboardVerticalOffset` for a screen's KeyboardAvoidingView. It measures
 * itself from its parent, which the line pushes down, so without this it
 * leaves its foot under the keyboard by the line's height.
 */
export const useKeyboardOffset = () => useContext(OfflineLineSpaceContext)?.height ?? 0
