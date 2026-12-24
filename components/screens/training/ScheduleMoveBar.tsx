import React, { useEffect, useRef } from 'react'
import { AccessibilityInfo, Platform, type HostInstance } from 'react-native'
import { XStack } from 'tamagui'
import { Supporting, TextAction } from '../../system'
import type { ScheduleMoveState } from '../../../lib/trainingScreens'
import { MIN_TOUCH } from './TrainingParts'

/** A notice the athlete also hears: its live region speaks, except on iOS. */
export function sayNotice(text: string, onNotice?: (notice: string | null) => void) {
  onNotice?.(text)
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text)
}

/** Moves keyboard and screen reader focus to a control. */
export function focusOn(node: unknown) {
  if (!node) return
  if (Platform.OS === 'web') {
    ;(node as { focus?: () => void }).focus?.()
    return
  }
  // The host view itself: no findNodeHandle, which the New Architecture drops.
  AccessibilityInfo.sendAccessibilityEvent(node as never, 'focus')
}

/**
 * The line docked over the tab bar while a workout is picked up, or when a
 * move didn't happen; null when there is neither. It stays put while the
 * athlete scrolls, turns the week or the month, or changes view, so Cancel is
 * always in reach.
 */
export function useScheduleMoveBar({
  picked,
  notice,
  onCancelMove,
  testID,
}: Pick<ScheduleMoveState, 'picked' | 'notice'> & {
  onCancelMove?: () => void
  testID: string
}): React.ReactNode {
  const cancelRef = useRef<HostInstance>(null)
  const name = picked?.name ?? null
  // Move leaves the screen when it is pressed, so focus goes to Cancel. Not
  // when the view opened with the workout already picked up.
  const had = useRef(name)
  useEffect(() => {
    if (name && !had.current) focusOn(cancelRef.current)
    had.current = name
  }, [name])

  if (!picked && !notice) return null
  return (
    <XStack items="center" justify="space-between" gap="$3" minH={MIN_TOUCH}>
      <Supporting
        flex={1}
        opacity={1}
        accessibilityLiveRegion="polite"
        aria-live="polite"
        testID={`${testID}-${notice ? 'notice' : 'moving'}`}
      >
        {notice ?? `Pick a day for ${name}`}
      </Supporting>
      {picked ? (
        <TextAction
          ref={cancelRef}
          label="Cancel"
          accessibilityLabel={`Cancel moving ${name}`}
          onPress={onCancelMove}
          testID={`${testID}-cancel-move`}
        />
      ) : null}
    </XStack>
  )
}
