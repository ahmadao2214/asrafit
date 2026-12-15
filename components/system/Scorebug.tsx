import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { ChevronRight } from '@tamagui/lucide-icons'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import {
  MUTED_ALPHA,
  phaseMarker,
  resolveSportSlug,
  sportTheme,
  type PhaseKey,
  type Scheme,
  type Sport,
} from '../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../lib/typeScale'
import { useScaledType } from './textScale'

const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] }
const LABEL_TRACKING = 0.96
/** The readout's height on both tabs, so switching between Today and Program moves nothing. */
export const SCOREBUG_HEIGHT = 44
const CHEVRON = 18

/** Slash-to-Wipe: one week step, and the shorter wipe when steps come faster than that. */
export const WIPE_MS = 260
export const WIPE_FAST_MS = 140
/** The new numeral settles this far, up or down, as it writes in. */
const WIPE_SETTLE = 3.5
const SLASH_W = 16
const WIPE_EASE = Easing.bezier(0.23, 1, 0.32, 1)

export interface ScorebugProps {
  sport: Sport | string
  scheme: Scheme
  /** The week shown: on Program, the week the ruler is on. */
  week: number
  /**
   * The shown week's phase. Program colours the numeral with that phase's
   * marker (DESIGN.md's one phase allowance); without it, the marker.
   */
  phase?: PhaseKey
  /** The shown week is locked: the numeral reads in the words at 0.72, never in a phase ink. */
  locked?: boolean
  /** The change came from the keyboard or the screen reader: swap with no wipe. */
  instant?: boolean
  /** The readout is one button (Today: opens Program; Program: back to this week). Gets the press event. */
  onPress?: (e: GestureResponderEvent) => void
  /** What the button does, spoken after the week. Default "Open Program." */
  actionLabel?: string
  /** A chevron after the readout. Default: on whenever it is a button. */
  chevron?: boolean
  testID?: string
}

/**
 * One brush pass across the numeral: on a chalkboard a dry-brush chalk slash
 * with a slate tooth and a few flecks; on a whiteboard a chisel-tip ink stroke
 * at about 32°, translucent, pooling a little at both ends.
 */
function Slash({ scheme, color, height }: { scheme: Scheme; color: string; height: number }) {
  const h = height
  const w = SLASH_W
  if (scheme === 'chalkboard') {
    // A slight arc, bottom-left to top-right, with gaps where the chalk skips the slate.
    const d = `M${w * 0.2} ${h * 0.92} Q${w * 0.38} ${h * 0.5} ${w * 0.8} ${h * 0.08}`
    return (
      <Svg width={w} height={h}>
        <Path
          d={d}
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
          opacity={0.5}
        />
        <Path
          d={d}
          stroke={color}
          strokeWidth={3}
          strokeLinecap="butt"
          strokeDasharray={[3, 1.6, 5, 2]}
          fill="none"
          opacity={0.9}
        />
        {/* At most six flecks, inside the digit's bounds. */}
        {[
          [0.15, 0.7],
          [0.62, 0.36],
          [0.9, 0.2],
          [0.3, 0.55],
          [0.75, 0.62],
          [0.45, 0.18],
        ].map(([fx, fy]) => (
          <Circle key={`${fx}-${fy}`} cx={w * fx} cy={h * fy} r={0.7} fill={color} opacity={0.6} />
        ))}
      </Svg>
    )
  }
  // About 32° off vertical: the chisel's broad edge.
  const lean = Math.tan((32 * Math.PI) / 180) * h * 0.25
  const d = `M${w / 2 - lean} ${h * 0.94} L${w / 2 + lean} ${h * 0.06}`
  return (
    <Svg width={w} height={h}>
      <Path d={d} stroke={color} strokeWidth={6} strokeLinecap="butt" fill="none" opacity={0.42} />
      <Circle cx={w / 2 - lean} cy={h * 0.92} r={3.2} fill={color} opacity={0.32} />
      <Circle cx={w / 2 + lean} cy={h * 0.08} r={2.6} fill={color} opacity={0.28} />
    </Svg>
  )
}

type Ink = { color: string; opacity: number }

/**
 * The week's numeral. When the week changes it wipes: a slash crosses the
 * digits in the direction of travel (left to right going later, right to left
 * going earlier), the old number cleared behind it as the new one writes in
 * and settles 3.5pt. 260ms, 140ms when weeks come faster than that, and none
 * at all for keyboard and screen-reader steps or under Reduce Motion. Nothing
 * runs at rest.
 */
function WipeNumeral({
  week,
  ink,
  scheme,
  slashColor,
  instant,
  fontSize,
  lineHeight,
  testID,
}: {
  week: number
  ink: Ink
  scheme: Scheme
  slashColor: string
  instant: boolean
  fontSize: number
  lineHeight: number
  testID: string
}) {
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(1)).current
  const [leaving, setLeaving] = useState<{
    week: number
    ink: Ink
    width: number
  } | null>(null)
  const [dir, setDir] = useState<1 | -1>(1)
  const [width, setWidth] = useState(0)
  const shown = useRef({ week, ink, width })
  shown.current.width = width
  const lastStart = useRef(-Infinity)
  const anim = useRef<Animated.CompositeAnimation | null>(null)

  useLayoutEffect(() => {
    const previous = shown.current
    shown.current = { week, ink, width }
    if (previous.week === week) return
    anim.current?.stop()
    if (instant || reduced !== false) {
      setLeaving(null)
      progress.setValue(1)
      return
    }
    const now = Date.now()
    const duration = now - lastStart.current < WIPE_MS ? WIPE_FAST_MS : WIPE_MS
    lastStart.current = now
    setDir(week > previous.week ? 1 : -1)
    setLeaving({
      week: previous.week,
      ink: previous.ink,
      width: previous.width,
    })
    progress.setValue(0)
    anim.current = Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: WIPE_EASE,
      useNativeDriver: Platform.OS !== 'web',
    })
    anim.current.start(({ finished }) => {
      if (finished) setLeaving(null)
    })
  }, [week]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => anim.current?.stop(), [])

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.ceil(e.nativeEvent.layout.width)
    if (w > 0 && w !== width) setWidth(w)
  }

  const W = Math.max(width, leaving?.width ?? 0, 1)
  const moving = leaving !== null
  // Reveal: the clip slides one way, its contents the other, so the digits stay put.
  const inClip = moving
    ? {
        transform: [
          {
            translateX: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [-dir * W, 0],
            }),
          },
        ],
      }
    : null
  const inBody = moving
    ? {
        transform: [
          {
            translateX: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [dir * W, 0],
            }),
          },
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [dir * WIPE_SETTLE, 0],
            }),
          },
        ],
      }
    : null
  const outClip = {
    transform: [
      {
        translateX: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, dir * W],
        }),
      },
    ],
  }
  const outBody = {
    transform: [
      {
        translateX: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -dir * W],
        }),
      },
    ],
  }
  const edgeFrom = dir === 1 ? -SLASH_W / 2 : W - SLASH_W / 2
  const edgeTo = dir === 1 ? W - SLASH_W / 2 : -SLASH_W / 2
  const slashStyle = {
    opacity: progress.interpolate({
      inputRange: [0, 0.12, 0.7, 1],
      outputRange: [0, 1, 1, 0],
    }),
    transform: [
      {
        translateX: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [edgeFrom, edgeTo],
        }),
      },
      // The slash widens into the wiper's sweep as it crosses.
      {
        scaleX: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.8],
        }),
      },
    ],
  }

  const numeral = (value: number, color: string, opacity: number, id?: string) => (
    <Text
      testID={id}
      fontFamily="$display"
      fontWeight="700"
      fontSize={fontSize}
      lineHeight={lineHeight}
      maxFontSizeMultiplier={MAX_FONT_SCALE.display}
      color={color as ColorTokens}
      opacity={opacity}
      style={TABULAR_NUMS}
    >
      {String(value)}
    </Text>
  )

  return (
    // The digit stage clips everything to the numeral's bounds: the slash, its
    // flecks and the wiper's widening never bleed past the digits.
    <View
      testID={`${testID}-stage`}
      style={{ position: 'relative', overflow: 'hidden', minWidth: moving ? W : undefined }}
    >
      <Animated.View
        style={[{ overflow: moving ? 'hidden' : 'visible' }, inClip]}
        onLayout={onLayout}
      >
        <Animated.View style={inBody}>
          {numeral(week, ink.color, ink.opacity, testID)}
        </Animated.View>
      </Animated.View>
      {leaving ? (
        <View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID={`${testID}-leaving`}
          style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: W }}
        >
          <Animated.View style={[{ overflow: 'hidden', flex: 1 }, outClip]}>
            <Animated.View style={outBody}>
              {numeral(leaving.week, leaving.ink.color, leaving.ink.opacity)}
            </Animated.View>
          </Animated.View>
          <Animated.View
            testID={`${testID}-slash`}
            style={[{ position: 'absolute', top: 0, left: 0 }, slashStyle]}
          >
            <Slash scheme={scheme} color={slashColor} height={lineHeight} />
          </Animated.View>
        </View>
      ) : null}
    </View>
  )
}

/**
 * The athlete's week on Today and Program (DESIGN.md): "WEEK" in the
 * words, then the number, Barlow Condensed, tabular, on one baseline. No box
 * and no other cell: no phase badge, since the ruler and the week card own
 * the phase. It is 44pt tall on both tabs.
 *
 * On Program it is alive: it shows the week the ruler is on, its numeral in
 * that phase's marker (`phaseMarker`), or in the words at 0.72 when the
 * week is locked, and it wipes from one number to the next.
 */
export function Scorebug({
  sport,
  scheme,
  week,
  phase,
  locked = false,
  instant = false,
  onPress,
  actionLabel = 'Open Program.',
  chevron,
  testID,
}: ScorebugProps) {
  const reducedMotion = useReducedMotion()
  const labelType = useScaledType(TYPE_SCALE.caption, MAX_FONT_SCALE.overline)
  const valueType = useScaledType(TYPE_SCALE.display, MAX_FONT_SCALE.display)
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  const inkHex = phase ? phaseMarker(slug, scheme, phase).hex : theme.marker.hex
  const ink: Ink = locked ? { color: words, opacity: MUTED_ALPHA } : { color: inkHex, opacity: 1 }
  // Chalk wipes chalk; the whiteboard's ink stroke is the new number's own ink.
  const slashColor = scheme === 'chalkboard' ? words : ink.color
  const showChevron = chevron ?? Boolean(onPress)

  const summary = `Week ${week}.`
  const accessibilityLabel = onPress ? `${summary} ${actionLabel}` : summary
  const baseId = testID ?? 'scorebug'

  // One tree whether or not it is a button. On the web an accessibility role
  // picks the element (a summary is a <section>, a button a <button>), and a
  // new element remounts everything inside it. So no ancestor of the numeral
  // ever changes: the readout keeps one role and one element, and the button
  // is a sibling laid over it, there only while there is something to press.
  // Leaving this week and coming back both keep the numeral and play the wipe.
  const pressable = Boolean(onPress)
  const [pressed, setPressed] = useState(false)
  const pressedStyle =
    pressed && pressable
      ? reducedMotion === false
        ? { opacity: 0.88, transform: [{ scale: 0.97 }] }
        : { opacity: 0.88 }
      : null
  return (
    <View
      testID={`${baseId}-frame`}
      style={{
        alignSelf: 'flex-start',
        minHeight: SCOREBUG_HEIGHT,
        minWidth: SCOREBUG_HEIGHT,
        position: 'relative',
      }}
    >
      <View style={pressedStyle}>
        <XStack
          testID={pressable ? `${baseId}-surface` : baseId}
          // The readout speaks for itself until the button over it does.
          accessible={!pressable}
          accessibilityRole="summary"
          accessibilityLabel={summary}
          aria-hidden={pressable}
          accessibilityElementsHidden={pressable}
          importantForAccessibility={pressable ? 'no-hide-descendants' : 'auto'}
          self="flex-start"
          minH={SCOREBUG_HEIGHT}
          items="center"
          gap="$1.5"
        >
          <XStack testID={`${baseId}-week`} items="baseline" gap="$2">
            <Text
              fontFamily="$body"
              fontSize={labelType.fontSize}
              lineHeight={labelType.lineHeight}
              maxFontSizeMultiplier={MAX_FONT_SCALE.overline}
              fontWeight="700"
              letterSpacing={LABEL_TRACKING}
              color={words as ColorTokens}
              opacity={MUTED_ALPHA}
            >
              WEEK
            </Text>
            <WipeNumeral
              week={week}
              ink={ink}
              scheme={scheme}
              slashColor={slashColor}
              instant={instant}
              fontSize={valueType.fontSize}
              lineHeight={valueType.lineHeight}
              testID={`${baseId}-week-value`}
            />
          </XStack>
          {showChevron ? (
            <YStack aria-hidden opacity={MUTED_ALPHA} testID={`${baseId}-chevron`}>
              <ChevronRight size={CHEVRON} color={words as ColorTokens} />
            </YStack>
          ) : null}
        </XStack>
      </View>
      {pressable ? (
        <Pressable
          onPress={onPress}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          testID={baseId}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          style={(): ViewStyle => ({
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignSelf: 'flex-start',
            minHeight: SCOREBUG_HEIGHT,
            minWidth: SCOREBUG_HEIGHT,
            cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
          })}
        />
      ) : null}
    </View>
  )
}

export default Scorebug
