import React, { useEffect, useRef, useState } from 'react'
import { Image, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import type { FirstRunQuestionStep } from '../../../lib/firstRunScreens'
import { STAGE_BAND } from '../../../lib/firstRunStage'
import { DRAW_IN_MS, LOADING_LOOP_MS, hopFamily } from '../../../lib/loadingMark'
import { resolveSportSlug, type Scheme, type Sport, type SportSlug } from '../../../lib/sportTokens'
import { SplashMark, splashSource, useSplashDraw } from '../../launch/SplashMark'
import { HopMark } from '../../loading/SportLoadingMark'
import { useSystemRoles } from '../../system'

const LOGO_SIZE = 72
/** Small enough to leave the band room for the hop, which lifts 0.42 of it. */
const MARK_SIZE = 46
/** The logo is gone before the pen is far into the sport. */
const HAND_OVER = FadeOut.duration(160).reduceMotion(ReduceMotion.Never)
const RETURN = FadeIn.duration(160).reduceMotion(ReduceMotion.Never)

/** The clocks start only when `useReducedMotion` allows, so Reanimated's own startup reading is skipped. */
const once = (duration: number) =>
  withTiming(1, {
    duration,
    easing: Easing.linear,
    reduceMotion: ReduceMotion.Never,
  })

function DrawnLogo({ scheme }: { scheme: Scheme }) {
  const { ms, inkReady } = useSplashDraw(true)
  return <SplashMark size={LOGO_SIZE} scheme={scheme} ms={ms} onLoad={inkReady} />
}

/** The athlete's sport. It draws in after the logo, and hops once for each answer. */
function SportAtRest({
  sport,
  hops,
  step,
  drawIn,
  still,
}: {
  sport: SportSlug
  hops: number
  step: number
  drawIn: boolean
  still: boolean
}) {
  const roles = useSystemRoles()
  const [drawsIn] = useState(drawIn && !still)
  const intro = useSharedValue(drawsIn ? 0 : 1)
  const t = useSharedValue(0)
  useEffect(() => {
    intro.value = drawsIn && !still ? once(DRAW_IN_MS) : 1
  }, [drawsIn, still, intro])

  const last = useRef({ step, hops })
  useEffect(() => {
    const answered = last.current.step === step && last.current.hops !== hops
    last.current = { step, hops }
    if (still) {
      t.value = 0
      return
    }
    // A second answer in the air doesn't start the hop again.
    if (!answered || (t.value > 0 && t.value < 1)) return
    t.value = 0
    t.value = once(LOADING_LOOP_MS.hop)
  }, [step, hops, still, t])

  return (
    <HopMark
      sport={sport}
      t={t}
      intro={drawsIn ? intro : null}
      family={hopFamily(sport)}
      size={MARK_SIZE}
      color={String(roles.marker)}
      words={String(roles.words)}
      ground={String(roles.boardSurface)}
    />
  )
}

/**
 * The one mark in the First Run's band: the AsraFit logo on the first question,
 * drawn once as the First Run opens, then the athlete's own sport in the same
 * spot. Nothing here loops. Decoration only: the scorebug carries the words.
 */
export function StageMark({
  sport,
  scheme,
  step,
  hops,
}: {
  sport: Sport | string
  scheme: Scheme
  step: FirstRunQuestionStep
  hops: number
}) {
  const reduced = useReducedMotion()
  const still = reduced !== false
  const slug = resolveSportSlug(sport)
  const logo = step === 1
  // The logo draws only as the First Run opens, and the sport only draws in after a logo.
  const [logoSeen, setLogoSeen] = useState(logo)
  const [sportSeen, setSportSeen] = useState(!logo)
  if (logo && !logoSeen) setLogoSeen(true)
  if (!logo && !sportSeen) setSportSeen(true)

  return (
    <View
      testID="first-run-mark"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: STAGE_BAND, width: LOGO_SIZE * 1.25 }}
    >
      {logo ? (
        <Animated.View
          key="logo"
          testID="first-run-mark-logo"
          entering={still || !sportSeen ? undefined : RETURN}
          exiting={still ? undefined : HAND_OVER}
          style={SPOT}
        >
          {still || sportSeen ? (
            <Image
              source={splashSource(scheme)}
              fadeDuration={0}
              style={{ width: LOGO_SIZE, height: LOGO_SIZE }}
            />
          ) : (
            <DrawnLogo scheme={scheme} />
          )}
        </Animated.View>
      ) : (
        <Animated.View key="sport" testID={`first-run-mark-${slug}`} style={[SPOT, GROUND]}>
          <SportAtRest sport={slug} hops={hops} step={step} drawIn={logoSeen} still={still} />
        </Animated.View>
      )}
    </View>
  )
}

const SPOT = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  alignItems: 'center',
  justifyContent: 'center',
} as const
/** The sport stands on its line, with the air above it. */
const GROUND = { justifyContent: 'flex-end', paddingBottom: 4 } as const
