import React, { useEffect } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { Supporting } from './Typography'

/**
 * A line that appears beside a control to say how its request is going: slow,
 * or failed. Read aloud once when it shows. Status has no colour role, so it
 * stays the words at full opacity.
 */
export function StatusNote({
  children,
  center = false,
  testID,
}: {
  children: string
  center?: boolean
  testID: string
}) {
  // iOS has no live regions, so it is told
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(children)
  }, [children])
  const web = Platform.OS === 'web'
  return (
    <Supporting
      opacity={1}
      text={center ? 'center' : undefined}
      role={web ? 'alert' : undefined}
      accessibilityLiveRegion={web ? undefined : 'polite'}
      testID={testID}
    >
      {children}
    </Supporting>
  )
}
