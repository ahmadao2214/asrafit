import React, { useEffect, useRef } from 'react'
import { Animated, Easing, Platform } from 'react-native'
import { View } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { MOTION } from '../../lib/motion'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { MUTED_OPACITY, hexWithAlpha, useSystemRoles } from './tokens'

export const SWITCH_WIDTH = 44
export const SWITCH_HEIGHT = 26
const STROKE = 2
const THUMB = 16
const INSET = (SWITCH_HEIGHT - STROKE * 2 - THUMB) / 2
const TRAVEL = SWITCH_WIDTH - STROKE * 2 - INSET * 2 - THUMB

export interface SwitchMarkProps {
  checked: boolean
  disabled?: boolean
  sport?: Sport | string
  scheme?: Scheme
  testID?: string
}

/**
 * The drawing of an on/off switch (DESIGN.md: a chosen item uses `marker` as a
 * stroke, never a fill). Off: a track stroked in the words at 0.72 with a muted
 * thumb on the left. On: the track stroked in `marker` with a `marker` thumb on
 * the right, so the state reads by position as well as colour.
 *
 * It is decorative. The row around it owns the press, `role="switch"`, the
 * label and the checked state, so tapping anywhere on the row flips it.
 */
export function SwitchMark({ checked, disabled = false, sport, scheme, testID }: SwitchMarkProps) {
  const roles = useSystemRoles({ sport, scheme })
  const reducedMotion = useReducedMotion()
  const progress = useRef(new Animated.Value(checked ? 1 : 0)).current
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    Animated.timing(progress, {
      toValue: checked ? 1 : 0,
      duration: reducedMotion === false ? MOTION.instrumentMs : MOTION.reducedMotionMs,
      easing: Easing.bezier(0.65, 0, 0.35, 1),
      useNativeDriver: Platform.OS !== 'web',
    }).start()
  }, [checked, progress, reducedMotion])

  const muted = hexWithAlpha(String(roles.words), MUTED_OPACITY)
  const stroke = checked ? roles.marker : muted
  const thumb = checked ? roles.marker : muted

  return (
    <View
      testID={testID}
      width={SWITCH_WIDTH}
      height={SWITCH_HEIGHT}
      rounded={SWITCH_HEIGHT / 2}
      borderWidth={STROKE}
      borderColor={stroke}
      bg="transparent"
      shrink={0}
      opacity={disabled ? 0.5 : 1}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Animated.View
        testID={testID ? `${testID}-thumb` : undefined}
        style={{
          position: 'absolute',
          top: INSET,
          left: INSET,
          width: THUMB,
          height: THUMB,
          borderRadius: THUMB / 2,
          backgroundColor: String(thumb),
          transform: [
            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, TRAVEL] }) },
          ],
        }}
      />
    </View>
  )
}
