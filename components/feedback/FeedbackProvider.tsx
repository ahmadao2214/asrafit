import { useCallback, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { useSegments } from 'expo-router'
import { useAuth } from '../../hooks/useAuth'
import { bugScreenForSegments } from '../../lib/bugScreens'
import { SportOwner, useRememberedSport } from '../../hooks/useRememberAthleteSport'
import { FeedbackOpener, RegisterSheet, type FeedbackOrigin } from './opener'
import { SendFeedbackSheet } from './SendFeedbackSheet'

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { user, clerkUser } = useAuth()
  // Clerk identifies the account before its Convex row finishes loading.
  const owner = clerkUser?.id ?? user?._id ?? null
  const current = bugScreenForSegments(useSegments())
  const [sheetCount, setSheetCount] = useState(0)
  const registerSheet = useCallback(() => {
    setSheetCount((count) => count + 1)
    return () => setSheetCount((count) => count - 1)
  }, [])
  // Freeze the origin at the tap. Navigation and a changing workout behind
  // the sheet must not silently change what the athlete agreed to share.
  const [feedback, setFeedback] = useState<{
    origin: FeedbackOrigin
    owner: typeof owner
    anonymous: boolean
  } | null>(null)
  if (feedback && feedback.owner !== owner) setFeedback(null)
  const open = (origin: FeedbackOrigin) => setFeedback({ origin, owner, anonymous: !user })
  const close = useCallback(() => setFeedback(null), [])
  // The portal is outside the route theme. Follow its sport without running a
  // program query here, so an error in that query cannot break sending feedback.
  const sport = useRememberedSport(user?._id ?? null)
  const isOpen = Boolean(feedback)
  const covered = sheetCount > 0 || isOpen

  return (
    <FeedbackOpener.Provider value={{ current, open, isOpen }}>
      <RegisterSheet.Provider value={registerSheet}>
        <View
          // Always a native view, so opening a sheet doesn't move the whole app to a new one.
          // On Android that can empty a canvas, the exercise figure included (#466).
          collapsable={false}
          style={{ flex: 1 }}
          aria-hidden={covered || undefined}
          accessibilityElementsHidden={covered}
          importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        >
          <SportOwner.Provider value={user?._id ?? null}>{children}</SportOwner.Provider>
        </View>
      </RegisterSheet.Provider>
      {feedback ? (
        <SendFeedbackSheet
          origin={feedback.origin}
          onClose={close}
          anonymous={feedback.anonymous}
          sport={feedback.anonymous ? undefined : (sport ?? undefined)}
        />
      ) : null}
    </FeedbackOpener.Provider>
  )
}
