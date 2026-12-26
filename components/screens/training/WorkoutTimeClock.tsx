import React, { useEffect, useId, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, TextInput, View, type ViewStyle } from 'react-native'
import { Minus, Plus } from '@tamagui/lucide-icons'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { Text, XStack, YStack } from 'tamagui'
import {
  nudged,
  onDrum,
  positionOf,
  ROLL,
  rolled,
  tickPath,
  typedTime,
  WHEEL_LABELS,
} from '../../../lib/timeWheel'
import { TIME_RANGE } from '../../../lib/workoutDraft'
import { OVERTIME_MINUTES } from '../../../lib/workoutScreenState'
import { spokenClock } from '../../../lib/workoutScreenText'
import {
  Caption,
  hexWithAlpha,
  markerInk,
  MUTED_OPACITY,
  systemRoles,
  TextAction,
  useSystemRoles,
} from '../../system'
import { Arrive } from './Arrive'
import { MIN_TOUCH } from './TrainingParts'
import type { TimeWheel } from './useTimeWheel'

const AnimatedPath = Animated.createAnimatedComponent(Path)
const EASE = Easing.bezier(0.23, 1, 0.32, 1)

/** The pointer stands on the drum. */
const POINTER = 16
const STRIP = { drum: 54, quarter: 18, stop: 13, fine: 12, label: 17, halfHour: 21 }
const FULL = { drum: 78, quarter: 32, stop: 24, fine: 22, label: 20, halfHour: 27 }
type DrumSize = typeof STRIP

export const STRIP_HEIGHT = POINTER + STRIP.drum + 6
const FACE_HEIGHT = 110
export const CLOCK_HEIGHT = FACE_HEIGHT + 6 + POINTER + FULL.drum + 4
/** The number's own room in the strip, and what of it opens the clock. */
const NUMBER_ROOM = 112
const NUMBER_TAP = 104
/** The drum runs to the edges of the screen, past the padding every screen has. */
const BLEED = 16
const HOLD_MESSAGE_MS = 2400

// ── The number ─────────────────────────────────────────────────────────────

/** One place of the number: its figures in a column, seen through a window one figure tall. */
function Figures({
  place,
  drawn,
  size,
  color,
}: {
  place: 'hundreds' | 'tens' | 'units'
  drawn: SharedValue<number>
  size: number
  color: string
}) {
  const style = useAnimatedStyle(() => {
    const at = rolled(drawn.get())[place]
    return { transform: [{ translateY: (place === 'hundreds' ? 1 - at : -at) * size }] }
  })
  const figures = place === 'hundreds' ? ['1'] : ROLL[place]
  return (
    <View
      style={{
        width: size * (place === 'hundreds' ? 0.37 : 0.47),
        height: size,
        overflow: 'hidden',
      }}
    >
      <Animated.View style={style}>
        {figures.map((figure, i) => (
          <NumberText key={i} size={size} color={color}>
            {figure}
          </NumberText>
        ))}
      </Animated.View>
    </View>
  )
}

/** The clock's figures. They are drawn to fit the clock, so they don't grow with the phone's text. */
function NumberText({ size, color, children }: { size: number; color: string; children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontWeight="700"
      fontSize={size}
      lineHeight={size}
      height={size}
      color={color as never}
      text="center"
      allowFontScaling={false}
      style={{ fontVariant: ['tabular-nums'] }}
    >
      {children}
    </Text>
  )
}

function ClockNumber({
  wheel,
  size,
  isOvertime,
}: {
  wheel: TimeWheel
  size: number
  isOvertime: boolean
}) {
  const roles = useSystemRoles()
  const { drawn, written, overtimes, still } = wheel
  const color = isOvertime ? roles.marker : roles.words
  // Into overtime the number jumps once
  const pop = useSharedValue(1)
  useEffect(() => {
    if (overtimes === 0 || still) return
    pop.set(
      withSequence(
        withTiming(1.14, { duration: 112, easing: EASE }),
        withTiming(1, { duration: 208, easing: EASE })
      )
    )
  }, [overtimes, still, pop])
  // The hundreds' room is always there. Without a hundred, the rest moves over its half
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: written === null ? -0.185 * size * (1 - rolled(drawn.get()).hundreds) : 0 },
      { scale: pop.get() },
    ],
  }))
  return (
    <Animated.View
      style={[{ flexDirection: 'row', height: size, justifyContent: 'center' }, style]}
    >
      {written !== null ? (
        <NumberText size={size} color={color}>
          {String(written)}
        </NumberText>
      ) : (
        (['hundreds', 'tens', 'units'] as const).map((place) => (
          <Figures key={place} place={place} drawn={drawn} size={size} color={color} />
        ))
      )}
    </Animated.View>
  )
}

function OvertimeSign({ isLarge }: { isLarge: boolean }) {
  const roles = useSystemRoles()
  return (
    <YStack
      bg={roles.marker}
      rounded={4}
      px={isLarge ? 11 : 5}
      height={isLarge ? 28 : 16}
      justify="center"
      testID="workout-clock-overtime"
    >
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={isLarge ? 21 : 12}
        lineHeight={isLarge ? 28 : 16}
        letterSpacing={isLarge ? 1.9 : 1}
        color={markerInk(roles.sport, roles.scheme)}
        allowFontScaling={false}
        whiteSpace="nowrap"
      >
        OVERTIME
      </Text>
    </YStack>
  )
}

/** "+2": what the last change did to the time. The line above says it aloud. */
function Cost({
  cost,
  size,
  still,
  style,
}: {
  cost: string
  size: number
  still: boolean
  style: ViewStyle
}) {
  const roles = useSystemRoles()
  if (!cost) return null
  return (
    <Arrive
      key={cost}
      still={still}
      from={0.2}
      rise={5}
      duration={220}
      style={[{ position: 'absolute' }, style]}
    >
      <NumberText size={size} color={roles.words}>
        {cost}
      </NumberText>
    </Arrive>
  )
}

// ── The drum ───────────────────────────────────────────────────────────────

function Ticks({
  kind,
  drawn,
  width,
  size,
  fill,
}: {
  kind: 'fine' | 'stop' | 'late'
  drawn: SharedValue<number>
  width: number
  size: DrumSize
  fill: string
}) {
  const { drum, quarter, stop, fine } = size
  const animatedProps = useAnimatedProps(() => ({
    d: tickPath(kind, drawn.get(), width, POINTER + drum, { quarter, stop, fine }),
  }))
  return <AnimatedPath animatedProps={animatedProps} fill={fill} />
}

const LABEL_ROOM = 48

function DrumLabel({
  minutes,
  drawn,
  width,
  size,
  color,
}: {
  minutes: number
  drawn: SharedValue<number>
  width: number
  size: DrumSize
  color: string
}) {
  const mark = positionOf(minutes)
  const style = useAnimatedStyle(() => {
    const at = onDrum(mark, drawn.get(), width)
    return {
      opacity: at ? Math.max(0.15, at.facing) : 0,
      transform: [
        { translateX: (at?.x ?? 0) + width / 2 - LABEL_ROOM / 2 },
        { scaleX: Math.max(0.05, at?.facing ?? 0) },
      ],
    }
  })
  const font = minutes % 30 === 0 ? size.halfHour : size.label
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 0,
          width: LABEL_ROOM,
          top: POINTER + (size.drum - size.quarter) / 2 + 2 - font / 2,
        },
        style,
      ]}
    >
      <NumberText size={font} color={color}>
        {String(minutes)}
      </NumberText>
    </Animated.View>
  )
}

/**
 * A steel drum seen from the front. It is dark on either ground, like the
 * instrument it is, so its colours are the chalkboard's.
 */
function Drum({
  wheel,
  size,
  isOvertime,
}: {
  wheel: TimeWheel
  size: DrumSize
  isOvertime: boolean
}) {
  const roles = useSystemRoles()
  const dark = systemRoles(roles.sport, 'chalkboard')
  const [width, setWidth] = useState(0)
  const id = useId().replace(/\W/g, '')
  const height = POINTER + size.drum
  const middle = width / 2
  const band = { x: 0, y: POINTER, width, height: size.drum }
  return (
    <View
      style={{ height }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {width > 0 ? (
        <>
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id={`${id}sheen`} x1="0" x2="1" y1="0" y2="0">
                <Stop offset="0" stopColor={dark.words} stopOpacity={0} />
                <Stop offset="0.22" stopColor={dark.words} stopOpacity={0.06} />
                <Stop offset="0.5" stopColor={dark.words} stopOpacity={0.16} />
                <Stop offset="0.78" stopColor={dark.words} stopOpacity={0.06} />
                <Stop offset="1" stopColor={dark.words} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={`${id}turn`} x1="0" x2="1" y1="0" y2="0">
                <Stop offset="0" stopColor={dark.boardSurface} stopOpacity={0.85} />
                <Stop offset="0.25" stopColor={dark.boardSurface} stopOpacity={0} />
                <Stop offset="0.75" stopColor={dark.boardSurface} stopOpacity={0} />
                <Stop offset="1" stopColor={dark.boardSurface} stopOpacity={0.85} />
              </LinearGradient>
              <LinearGradient id={`${id}light`} x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={dark.words} stopOpacity={0.2} />
                <Stop offset="0.1" stopColor={dark.words} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={`${id}shade`} x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0.8" stopColor={dark.instrumentBackground} stopOpacity={0} />
                <Stop offset="1" stopColor={dark.instrumentBackground} stopOpacity={0.4} />
              </LinearGradient>
            </Defs>
            <Rect {...band} fill={dark.boardSurface} />
            <Rect {...band} fill={`url(#${id}sheen)`} />
            <Ticks
              kind="fine"
              drawn={wheel.drawn}
              width={width}
              size={size}
              fill={hexWithAlpha(dark.instrumentBackground, 0.55)}
            />
            <Ticks kind="stop" drawn={wheel.drawn} width={width} size={size} fill={dark.words} />
            <Ticks kind="late" drawn={wheel.drawn} width={width} size={size} fill={dark.marker} />
            <Rect {...band} fill={`url(#${id}turn)`} />
            <Rect {...band} fill={`url(#${id}light)`} />
            <Rect {...band} fill={`url(#${id}shade)`} />
            <Path d={`M${middle - 9} 0h18l-9 13z`} fill={isOvertime ? roles.marker : roles.words} />
          </Svg>
          <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
            {WHEEL_LABELS.map((minutes) => (
              <DrumLabel
                key={minutes}
                minutes={minutes}
                drawn={wheel.drawn}
                width={width}
                size={size}
                color={minutes >= OVERTIME_MINUTES ? dark.marker : dark.words}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  )
}

const KEYS: Record<string, 1 | -1> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }

/** The wheel a finger turns, and the slider a key or a screen reader does. */
function Wheel({
  wheel,
  size,
  isOvertime,
}: {
  wheel: TimeWheel
  size: DrumSize
  isOvertime: boolean
}) {
  const text = spokenClock(wheel.showing, isOvertime)
  const web =
    Platform.OS === 'web'
      ? ({
          tabIndex: 0,
          'aria-valuemin': TIME_RANGE.least,
          'aria-valuemax': TIME_RANGE.most,
          'aria-valuenow': wheel.showing,
          'aria-valuetext': text,
          onKeyDown: (event: { key: string; preventDefault: () => void }) => {
            const step = KEYS[event.key]
            if (step) wheel.nudge(step)
            else if (event.key === 'Home') wheel.toLeast()
            else if (event.key === 'End') wheel.toMost()
            else return
            event.preventDefault()
          },
        } as object)
      : null
  return (
    <View
      ref={wheel.drum}
      {...wheel.panHandlers}
      {...web}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Workout time"
      accessibilityValue={{
        min: TIME_RANGE.least,
        max: TIME_RANGE.most,
        now: wheel.showing,
        text,
      }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) =>
        wheel.nudge(nativeEvent.actionName === 'increment' ? 1 : -1)
      }
      // web: a drag turns the wheel, and never the page or a selection
      style={
        Platform.OS === 'web'
          ? ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object)
          : null
      }
      testID="workout-clock-wheel"
    >
      <Drum wheel={wheel} size={size} isOvertime={isOvertime} />
    </View>
  )
}

// ── The two sizes ──────────────────────────────────────────────────────────

/** Under the rows: the time, and the wheel to change it. The time opens the clock in full. */
function Strip({ wheel, cost, onOpen }: { wheel: TimeWheel; cost: string; onOpen: () => void }) {
  const isOvertime = wheel.showing >= OVERTIME_MINUTES
  return (
    <View style={{ height: STRIP_HEIGHT }} testID="workout-clock-strip">
      <View style={{ marginLeft: NUMBER_ROOM }}>
        <Wheel wheel={wheel} size={STRIP} isOvertime={isOvertime} />
      </View>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${spokenClock(wheel.showing, isOvertime)}. Open the clock`}
        style={({ pressed }) => ({
          position: 'absolute',
          left: 0,
          top: 0,
          width: NUMBER_TAP,
          height: STRIP_HEIGHT,
          opacity: pressed ? MUTED_OPACITY : 1,
        })}
        testID="workout-clock-open"
      >
        <YStack width={66} items="center" pt={9} pointerEvents="none" aria-hidden>
          <ClockNumber wheel={wheel} size={50} isOvertime={isOvertime} />
          <YStack height={16} mt={1}>
            {isOvertime ? <OvertimeSign isLarge={false} /> : <MinWord />}
          </YStack>
        </YStack>
        <Cost cost={cost} size={18} still={wheel.still} style={{ left: 66, top: 14 }} />
      </Pressable>
    </View>
  )
}

const MinWord = () => (
  <Caption fontWeight="600" letterSpacing={0.8} opacity={MUTED_OPACITY}>
    MIN
  </Caption>
)

function StepButton({ wheel, by }: { wheel: TimeWheel; by: 1 | -1 }) {
  const roles = useSystemRoles()
  const isAtEnd = nudged(wheel.minutes, by) === wheel.minutes
  const Icon = by > 0 ? Plus : Minus
  return (
    <Pressable
      onPress={() => (isAtEnd ? undefined : wheel.send({ type: 'TAP_TIME', to: wheel.step(by) }))}
      // The wheel beside it is the one control a screen reader needs
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...(Platform.OS === 'web' ? { tabIndex: -1 as const } : null)}
      style={({ pressed }): ViewStyle => ({
        position: 'absolute',
        top: (FACE_HEIGHT - 52) / 2,
        ...(by > 0 ? { right: 4 } : { left: 4 }),
        width: 52,
        height: 52,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: isAtEnd ? 0.25 : pressed ? MUTED_OPACITY : 1,
        transform: [{ scale: pressed && !isAtEnd ? 0.94 : 1 }],
      })}
      testID={by > 0 ? 'workout-clock-more' : 'workout-clock-less'}
    >
      <Icon size={24} color={roles.words} />
    </Pressable>
  )
}

/** The number as a field. Leaving it is Done; Escape or an empty field keeps the time. */
function TimeField({ wheel, onNote }: { wheel: TimeWheel; onNote: (note: string | null) => void }) {
  const roles = useSystemRoles()
  const [text, setText] = useState('')
  const isDone = useRef(false)
  const finish = (typed: string) => {
    if (isDone.current) return
    isDone.current = true
    const { minutes, note } = typedTime(typed)
    onNote(note)
    wheel.send({ type: 'TYPED', minutes })
  }
  return (
    <XStack height={FACE_HEIGHT} items="center" justify="center">
      <TextInput
        autoFocus
        value={text}
        onChangeText={(next) => {
          setText(next.replace(/\D/g, ''))
          wheel.send({ type: 'TYPING', minutes: typedTime(next).minutes })
        }}
        onSubmitEditing={() => finish(text)}
        onBlur={() => finish(text)}
        onKeyPress={({ nativeEvent }) => {
          if (nativeEvent.key === 'Escape') finish('')
        }}
        keyboardType="number-pad"
        inputMode="numeric"
        returnKeyType="done"
        maxLength={3}
        placeholder={String(wheel.minutes)}
        placeholderTextColor={hexWithAlpha(roles.words, 0.3)}
        selectionColor={roles.marker}
        accessibilityLabel={`Minutes, ${TIME_RANGE.least} to ${TIME_RANGE.most}`}
        allowFontScaling={false}
        style={{
          width: 134,
          height: 76,
          padding: 0,
          textAlign: 'center',
          fontFamily: 'BarlowCondensedBold',
          fontSize: 64,
          color: roles.words,
          borderBottomWidth: 2,
          borderBottomColor: roles.marker,
          ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
        }}
        testID="workout-clock-field"
      />
      <YStack position="absolute" r="$2">
        <TextAction label="Done" onPress={() => finish(text)} testID="workout-clock-done" />
      </YStack>
    </XStack>
  )
}

/** Over the lower half: the time large, a button on each side, and the wheel edge to edge. */
function Face({ wheel, cost }: { wheel: TimeWheel; cost: string }) {
  const roles = useSystemRoles()
  const isOvertime = wheel.showing >= OVERTIME_MINUTES
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(null), HOLD_MESSAGE_MS)
    return () => clearTimeout(timer)
  }, [note])
  return (
    <View style={{ height: CLOCK_HEIGHT }} testID="workout-clock-full">
      <YStack
        height={FACE_HEIGHT}
        bg={roles.boardSurface}
        borderWidth={isOvertime ? 3 : 1}
        borderColor={isOvertime ? roles.marker : hexWithAlpha(roles.words, MUTED_OPACITY)}
      >
        {wheel.isTyping ? (
          <TimeField wheel={wheel} onNote={setNote} />
        ) : (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: FACE_HEIGHT,
              top: isOvertime ? -3 : -1,
            }}
          >
            <Pressable
              onPress={() => wheel.send({ type: 'TYPE' })}
              accessibilityRole="button"
              accessibilityLabel="Type the minutes"
              style={({ pressed }) => ({
                alignSelf: 'center',
                minWidth: 2 * MIN_TOUCH + 64,
                height: FACE_HEIGHT,
                alignItems: 'center',
                paddingTop: 8,
                opacity: pressed ? MUTED_OPACITY : 1,
              })}
              testID="workout-clock-type"
            >
              <View pointerEvents="none" aria-hidden style={{ alignItems: 'center' }}>
                <ClockNumber wheel={wheel} size={64} isOvertime={isOvertime} />
                <YStack height={28} mt={1} justify="center">
                  {note ? (
                    <Caption fontWeight="600">{note}</Caption>
                  ) : isOvertime ? (
                    <OvertimeSign isLarge />
                  ) : (
                    <MinWord />
                  )}
                </YStack>
                <Cost
                  cost={cost}
                  size={22}
                  still={wheel.still}
                  style={{ left: '100%', marginLeft: -4, top: 6 } as ViewStyle}
                />
              </View>
            </Pressable>
            <StepButton wheel={wheel} by={-1} />
            <StepButton wheel={wheel} by={1} />
          </View>
        )}
      </YStack>
      <View
        style={{ marginTop: 6, marginHorizontal: -BLEED, opacity: wheel.isTyping ? 0.12 : 1 }}
        pointerEvents={wheel.isTyping ? 'none' : 'auto'}
      >
        <Wheel wheel={wheel} size={FULL} isOvertime={isOvertime} />
      </View>
    </View>
  )
}

/** The workout's time, and the wheel that changes it, in one of its two sizes. */
export function WorkoutTimeClock({
  wheel,
  cost,
  size,
  onOpen,
}: {
  wheel: TimeWheel
  /** "+2" beside the time. Empty for nothing. */
  cost: string
  size: 'strip' | 'full'
  onOpen: () => void
}) {
  return size === 'strip' ? (
    <Strip wheel={wheel} cost={cost} onOpen={onOpen} />
  ) : (
    <Face wheel={wheel} cost={cost} />
  )
}
