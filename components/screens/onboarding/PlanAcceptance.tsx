import React, { useEffect, useRef } from 'react'
import { Platform, Pressable, type GestureResponderEvent, type HostInstance } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import * as WebBrowser from 'expo-web-browser'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { acceptanceParts, acceptanceText, LEGAL_URLS } from '../../../lib/legal'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import type { AgeGroup } from '../../../types'
import { Supporting, TickMark, focusOn, spaceActivates, useDrawnLine } from '../../system'

export const ACCEPT_HINT = 'Check this box to continue'

/** Keeps a document's name on one line. */
const NO_BREAK = '\u00A0'

/** How far the row rises when a button is tapped before the box is checked, and for how long. */
const RISE = 6
const RISE_MS = 300

/** The square `TickMark` draws in, and the room above and below the sentence beside it. */
const BOX = 28
const SENTENCE_PAD = 12

/**
 * Web only: Enter follows a link. The legal links are text inside a sentence,
 * which the browser focuses (role="link") but never clicks on Enter.
 */
function enterActivates(follow: () => void): Record<string, unknown> {
  if (Platform.OS !== 'web') return {}
  return {
    onKeyDown: (event: { key?: string; repeat?: boolean; preventDefault: () => void }) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      if (!event.repeat) follow()
    },
  }
}

export interface PlanAcceptanceProps {
  ageGroup?: AgeGroup
  checked: boolean
  /** How many times a button was tapped with the box unchecked. 0 shows no hint. */
  asks: number
  onToggle: () => void
  onDisclaimer: () => void
  testID: string
}

/** The one agreement: a box, and a sentence whose three documents open from it. */
export function PlanAcceptance({
  ageGroup,
  checked,
  asks,
  onToggle,
  onDisclaimer,
  testID,
}: PlanAcceptanceProps) {
  const box = useRef<HostInstance>(null)
  const reduced = useReducedMotion()
  const line = useDrawnLine(TYPE_SCALE.supporting, MAX_FONT_SCALE.running)
  const rise = useSharedValue(0)
  useEffect(() => {
    if (!asks) return
    focusOn(box.current)
    if (reduced !== false) return
    const half = {
      duration: RISE_MS / 2,
      easing: Easing.bezier(0.65, 0, 0.35, 1),
      // Reanimated keeps the setting it read at startup; `reduced` is the current one.
      reduceMotion: ReduceMotion.Never,
    }
    rise.value = withSequence(ReduceMotion.Never, withTiming(-RISE, half), withTiming(0, half))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one rise for each early tap
  }, [asks])
  const risen = useAnimatedStyle(() => ({ transform: [{ translateY: rise.value }] }))

  return (
    <YStack>
      {asks ? (
        <Supporting
          testID={`${testID}-accept-hint`}
          opacity={1}
          color="marker"
          fontWeight="600"
          accessibilityLiveRegion="polite"
          role="alert"
          pt="$1"
        >
          {ACCEPT_HINT}
        </Supporting>
      ) : null}
      <Animated.View style={risen}>
        {/* The box and the sentence meet, so no part of the row ignores a tap. */}
        <XStack items="flex-start">
          <Pressable
            ref={box}
            testID={`${testID}-accept`}
            accessibilityRole="checkbox"
            accessibilityLabel={acceptanceText(ageGroup)}
            accessibilityHint={asks ? ACCEPT_HINT : undefined}
            accessibilityState={{ checked }}
            aria-checked={checked}
            onPress={onToggle}
            {...spaceActivates(onToggle)}
            hitSlop={{ left: 10 }}
            style={{
              // The drawn box starts 2pt inside its square: line its edge up with the buttons.
              marginLeft: -2,
              paddingRight: 9,
              paddingTop: SENTENCE_PAD + (line - BOX) / 2,
              paddingBottom: 8,
              cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
            }}
          >
            <TickMark on={checked} asked={asks > 0} drawn />
          </Pressable>
          <Supporting
            flex={1}
            opacity={1}
            py={SENTENCE_PAD}
            onPress={onToggle}
            cursor={Platform.OS === 'web' ? 'pointer' : undefined}
          >
            {acceptanceParts(ageGroup).map((part) => {
              if (typeof part === 'string') return part
              const openLink = () => {
                if (part.link === 'disclaimer') onDisclaimer()
                else void WebBrowser.openBrowserAsync(LEGAL_URLS[part.link])
              }
              return (
                <Supporting
                  key={part.link}
                  testID={`${testID}-link-${part.link}`}
                  accessibilityRole="link"
                  accessibilityLabel={part.name}
                  opacity={1}
                  textDecorationLine="underline"
                  onPress={(event: GestureResponderEvent) => {
                    event?.stopPropagation?.()
                    openLink()
                  }}
                  {...enterActivates(openLink)}
                >
                  {part.text.replace(' ', NO_BREAK)}
                </Supporting>
              )
            })}
          </Supporting>
        </XStack>
      </Animated.View>
    </YStack>
  )
}
