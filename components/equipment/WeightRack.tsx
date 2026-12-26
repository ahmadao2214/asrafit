import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Platform, Pressable, View, useWindowDimensions, type ViewInstance } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { Plus } from '@tamagui/lucide-icons'
import { Text, XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import {
  PER_SHELF,
  countOf,
  rangeWords,
  sharedCount,
  slotAt,
  slotLabel,
  touchedWords,
  weightNumber,
  type OwnedWeights,
  type RackUnit,
  type WeightKind,
} from '../../lib/homeRack'
import {
  rackRule,
  slotsOn,
  typingOn,
  type Landing,
  type RackAction,
  type RackState,
} from '../../lib/rackState'
import { FeedbackError, FeedbackField } from '../feedback/FeedbackParts'
import { Segmented } from '../screens/training/TrainingParts'
import {
  Body,
  Caption,
  MAX_SHEET_WIDTH,
  MUTED_OPACITY,
  Supporting,
  focusOn,
  hexWithAlpha,
  numeric,
  spaceActivates,
  useSystemRoles,
} from '../system'
import type { Inside, Point } from './slide'
import { useSlide } from './useSlide'
import { AdjustableWeight, RACK_PAINT, RackWeight } from './WeightArt'

const GUTTER = 16
const UPRIGHT = 9
const SHELF = 8
/** A shelf's height for each kind, before it is scaled to the screen. In kg a line of pounds goes on top. */
const ROOM = { dumbbell: 60, kettlebell: 78, kilograms: 92 }
/** The rack was drawn for a 360 pt phone. */
const DRAWN_WIDTH = 310
const LOW_SHELF = 60
/** Android asks for 48. */
export const RACK_TOUCH = 48
/** A browser ends a slide with a click, a moment after the finger lifts. */
const AFTER_SLIDE_MS = 60

const COUNTS = {
  dumbbell: [
    { value: '2', label: 'Pair' },
    { value: '1', label: 'One' },
  ],
  kettlebell: [
    { value: '1', label: 'One' },
    { value: '2', label: 'Pair' },
  ],
} as const
/** `''` while the weights just touched aren't all pairs, or all single. */
type CountChoice = '1' | '2' | ''

const LAND_MS = 200
const PUFF_MS = 340
const PUFF = Array.from({ length: 8 }, (_, i) => {
  const angle = Math.PI * (0.05 + 0.9 * (i / 7))
  return {
    x: Math.cos(angle) * (18 + (i % 3) * 7),
    y: -Math.sin(angle) * (5 + (i % 4) * 4),
  }
})

function Speck({ away, x, y }: { away: SharedValue<number>; x: number; y: number }) {
  const { words } = useSystemRoles()
  const style = useAnimatedStyle(() => ({
    opacity: 0.9 * (1 - away.value),
    transform: [{ translateX: x * away.value }, { translateY: y * away.value }],
  }))
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: 3,
          height: 3,
          borderRadius: 2,
          backgroundColor: String(words),
        },
        style,
      ]}
    />
  )
}

/** Chalk off the shelf as a weight is put down. */
function ChalkPuff() {
  const away = useSharedValue(0)
  const [over, setOver] = useState(false)
  useEffect(() => {
    away.value = withTiming(1, { duration: PUFF_MS, easing: Easing.out(Easing.quad) })
    const timer = setTimeout(() => setOver(true), PUFF_MS)
    return () => clearTimeout(timer)
  }, [away])
  if (over) return null
  return (
    <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: '50%' }}>
      {PUFF.map((speck, i) => (
        <Speck key={i} away={away} {...speck} />
      ))}
    </View>
  )
}

function Slot({
  kind,
  lb,
  unit,
  count,
  width,
  height,
  scale,
  landing,
  touch,
  onPress,
  testID,
}: {
  kind: WeightKind
  lb: number
  unit: RackUnit
  count: 0 | 1 | 2
  width: number
  height: number
  scale: number
  landing: Landing | null
  touch: ReturnType<Inside>
  onPress: () => void
  testID: string
}) {
  const moves = useReducedMotion() === false && landing !== null
  const above = useSharedValue(0)
  useEffect(() => {
    if (!moves) return
    above.value = 1
    above.value = withTiming(0, {
      duration: LAND_MS,
      easing: Easing.out(Easing.cubic),
      // Reanimated keeps the setting it read at startup; `moves` is the current one.
      reduceMotion: ReduceMotion.Never,
    })
  }, [above, moves])
  const falling = useAnimatedStyle(() => ({
    transform: [{ translateY: -14 * above.value }, { rotate: `${-4 * above.value}deg` }],
  }))
  return (
    <Pressable
      {...touch}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={slotLabel(lb, count, unit)}
      accessibilityState={{ checked: count > 0 }}
      aria-checked={count > 0}
      onPress={onPress}
      {...spaceActivates(onPress)}
      style={{ width, height, alignItems: 'center', justifyContent: 'flex-end', borderRadius: 6 }}
    >
      {unit === 'kg' ? (
        // Close over its own bell, not under the shelf above
        <Caption numeric mb="$1" text="center" maxFontSizeMultiplier={1} pointerEvents="none">
          {`${lb} lb`}
        </Caption>
      ) : null}
      <Animated.View style={falling} pointerEvents="none">
        <RackWeight
          kind={kind}
          lb={lb}
          number={weightNumber(lb, unit)}
          count={count}
          scale={scale}
        />
      </Animated.View>
      {moves && landing === 'chalk' ? <ChalkPuff /> : null}
    </Pressable>
  )
}

function Upright({ side }: { side: 'left' | 'right' }) {
  const roles = useSystemRoles()
  return (
    <YStack
      pointerEvents="none"
      position="absolute"
      t={0}
      b={-SHELF}
      {...(side === 'left' ? { l: 0 } : { r: 0 })}
      width={UPRIGHT}
      rounded={3}
      bg={RACK_PAINT.upright}
      borderWidth={1}
      borderColor={hexWithAlpha(roles.words, MUTED_OPACITY)}
    />
  )
}

function Shelf() {
  const roles = useSystemRoles()
  return (
    <YStack
      pointerEvents="none"
      height={SHELF}
      mx={-1}
      bg={RACK_PAINT.shelf}
      borderWidth={1}
      borderColor={hexWithAlpha(roles.words, MUTED_OPACITY)}
    />
  )
}

export interface WeightRackProps {
  kind: WeightKind
  value: OwnedWeights
  /** What the numbers on the kettlebells are in. */
  unit: RackUnit
  /** What they are doing on it. `send` says what they did next (lib/rackState.ts). */
  rack: RackState
  send: (action: RackAction) => void
  /** Opens the adjustable dumbbell's own page. */
  onAdjustable: () => void
  testID: string
}

/**
 * A rack of dumbbells or kettlebells. Tap the ones you have, or slide across a set. Every weight
 * is a checkbox, so nothing here needs the slide.
 */
export function WeightRack({
  kind,
  value,
  unit,
  rack,
  send,
  onAdjustable,
  testID,
}: WeightRackProps) {
  const roles = useSystemRoles()
  const { width: windowWidth } = useWindowDimensions()
  const width = Math.min(MAX_SHEET_WIDTH, windowWidth) - 2 * GUTTER
  const scale = Math.min(1.2, (width - 2 * UPRIGHT) / DRAWN_WIDTH)
  const room = kind === 'kettlebell' && unit === 'kg' ? ROOM.kilograms : ROOM[kind]
  const cell = { width: (width - 2 * UPRIGHT) / PER_SHELF, height: room * scale }

  const { touched, landed } = rack
  const slots = slotsOn(rack, value, unit)
  const typing = typingOn(rack)
  const rule = rackRule(rack, value, unit)
  // A weight on the shelves is answered in the line over them: the field may be a screen away
  const answer = typing?.refused === 'wrong' ? null : rule
  const isAdjustable = kind === 'dumbbell'

  // A browser may end a slide with a click on the weight under the finger
  const slidUntil = useRef(0)
  const tap = (lb: number) => {
    if (Date.now() >= slidUntil.current) send({ do: 'tap', lb })
  }
  const pointAt = (at: Point) =>
    slotAt(
      { x: at.x - UPRIGHT, y: at.y },
      { width: cell.width, height: cell.height + SHELF },
      slots
    )
  const { surface, inside } = useSlide({
    takes: 'sideways',
    onStart: (at) => {
      const from = pointAt(at)
      if (from !== null) send({ do: 'slide', from })
    },
    onMove: (at) => {
      const lb = pointAt(at)
      if (lb !== null) send({ do: 'slideTo', lb })
    },
    onEnd: () => {
      slidUntil.current = Date.now() + AFTER_SLIDE_MS
      send({ do: 'lift' })
    },
  })

  // On web the field and Add take the keyboard's focus with them, and the sheet would give it to Back
  const otherButton = useRef<ViewInstance>(null)
  const hasAdded = useRef(false)
  useEffect(() => {
    if (Platform.OS === 'web' && hasAdded.current && !typing) focusOn(otherButton.current)
    hasAdded.current = false
  })

  const count = sharedCount(value, touched)
  const shelves = Array.from({ length: Math.ceil(slots.length / PER_SHELF) }, (_, i) =>
    slots.slice(i * PER_SHELF, (i + 1) * PER_SHELF)
  )

  return (
    <YStack testID={testID}>
      <XStack minH={RACK_TOUCH + 10} mb="$2" items="center" justify="space-between" gap="$3">
        {answer ? (
          <YStack shrink={1}>
            <FeedbackError testID={`${testID}-rule`}>{answer}</FeedbackError>
          </YStack>
        ) : touched.length > 0 ? (
          <Text
            testID={`${testID}-touched`}
            accessibilityLiveRegion="polite"
            aria-live="polite"
            fontFamily="$display"
            fontWeight="700"
            fontSize={24}
            lineHeight={30}
            maxFontSizeMultiplier={1.35}
            color={roles.words}
            shrink={1}
            style={numeric}
          >
            {touchedWords(touched, slots, unit)}
          </Text>
        ) : (
          <Supporting testID={`${testID}-hint`}>Tap one. Slide for a set.</Supporting>
        )}
        {touched.length > 0 ? (
          <Segmented<CountChoice>
            options={COUNTS[kind]}
            value={count ? `${count}` : ''}
            onChange={(next) => send({ do: 'count', count: next === '2' ? 2 : 1 })}
            label="How many"
            fitContent
            minTouch={RACK_TOUCH}
            testID={`${testID}-count`}
          />
        ) : null}
      </XStack>

      <View
        {...surface}
        testID={`${testID}-shelves`}
        role="group"
        aria-label={kind === 'dumbbell' ? 'Dumbbells' : 'Kettlebells'}
        style={[surface.style, { width, paddingHorizontal: UPRIGHT, marginBottom: SHELF }]}
      >
        <Upright side="left" />
        <Upright side="right" />
        {shelves.map((shelf, row) => (
          <YStack key={shelf[0]}>
            <XStack>
              {shelf.map((lb, column) => (
                <Slot
                  key={lb}
                  kind={kind}
                  lb={lb}
                  unit={unit}
                  count={countOf(value, lb)}
                  {...cell}
                  scale={scale}
                  landing={landed?.weights.includes(lb) ? landed.as : null}
                  touch={inside({
                    x: UPRIGHT + column * cell.width,
                    y: row * (cell.height + SHELF),
                  })}
                  onPress={() => tap(lb)}
                  testID={`${testID}-${lb}`}
                />
              ))}
            </XStack>
            <Shelf />
          </YStack>
        ))}
        {rule && !answer ? (
          <YStack px="$2" pt="$2" items="center">
            <FeedbackError testID={`${testID}-rule`}>{rule}</FeedbackError>
          </YStack>
        ) : typing ? (
          // The rule's line, so the field stays put above the keyboard when it shows
          <YStack pt="$2" aria-hidden>
            <Supporting> </Supporting>
          </YStack>
        ) : null}
        {/* Large text on a small phone puts the second one under the first */}
        <XStack minH={LOW_SHELF} items="center" flexWrap="wrap">
          {typing ? (
            <OtherWeight
              text={typing.text}
              unit={unit}
              onChange={(text) => send({ do: 'type', text })}
              onSubmit={() => {
                hasAdded.current = true
                send({ do: 'add' })
              }}
              onBlur={() => send({ do: 'blur' })}
              testID={`${testID}-other`}
            />
          ) : (
            <>
              {isAdjustable ? (
                <LowButton
                  label={value.adjustable ? rangeWords(value.adjustable) : 'Adjustable'}
                  accessibilityLabel={
                    value.adjustable ? `Adjustable, ${rangeWords(value.adjustable)}` : 'Adjustable'
                  }
                  isSet={!!value.adjustable}
                  onPress={onAdjustable}
                  testID={`${testID}-adjustable`}
                >
                  <AdjustableWeight
                    to={value.adjustable?.to ?? 50}
                    scale={0.42 * Math.min(1, scale)}
                    ghost={!value.adjustable}
                  />
                </LowButton>
              ) : null}
              <LowButton
                buttonRef={otherButton}
                label="Other weight"
                onPress={() => send({ do: 'other' })}
                testID={`${testID}-other`}
              >
                <Plus size={18} color={roles.words} />
              </LowButton>
            </>
          )}
        </XStack>
        <Shelf />
      </View>
    </YStack>
  )
}

/** One of the two things on the lowest shelf. */
function LowButton({
  buttonRef,
  label,
  accessibilityLabel = label,
  isSet = false,
  onPress,
  children,
  testID,
}: {
  buttonRef?: RefObject<ViewInstance | null>
  label: string
  accessibilityLabel?: string
  isSet?: boolean
  onPress: () => void
  children: ReactNode
  testID: string
}) {
  return (
    <Pressable
      ref={buttonRef}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1,
        minHeight: LOW_SHELF,
        justifyContent: 'center',
        opacity: pressed ? MUTED_OPACITY : 1,
      })}
    >
      <XStack items="center" justify="center" gap="$2" pointerEvents="none">
        <YStack aria-hidden>{children}</YStack>
        <Body
          fontWeight="600"
          fontSize={14}
          lineHeight={20}
          numeric
          shrink={1}
          color={isSet ? 'marker' : 'words'}
        >
          {label}
        </Body>
      </XStack>
    </Pressable>
  )
}

/** A weight the rack doesn't have. Opened by a tap, so its keyboard comes up at once. */
function OtherWeight({
  text,
  unit,
  onChange,
  onSubmit,
  onBlur,
  testID,
}: {
  text: string
  unit: RackUnit
  onChange: (text: string) => void
  onSubmit: () => void
  onBlur: () => void
  testID: string
}) {
  return (
    <XStack flex={1} items="center" justify="center" gap="$2" px="$2" py="$1.5">
      <YStack width={104}>
        <FeedbackField
          label={unit === 'kg' ? 'Weight in kilograms' : 'Weight in pounds'}
          hideLabel
          value={text}
          onChangeText={onChange}
          maxLength={5}
          inputProps={{
            autoFocus: true,
            keyboardType: 'decimal-pad',
            inputMode: 'decimal',
            autoComplete: 'off',
            returnKeyType: 'done',
            submitBehavior: 'submit',
            // The same for the web, which doesn't know that one
            blurOnSubmit: false,
            onSubmitEditing: onSubmit,
            // On web a control being pressed takes the focus, and says itself what happens next.
            // A tap beside them all gives it to the sheet, which Tab can't reach.
            onBlur: (event) => {
              const { relatedTarget } = event as { relatedTarget?: { tabIndex: number } | null }
              if (!relatedTarget || relatedTarget.tabIndex < 0) onBlur()
            },
          }}
          testID={`${testID}-field`}
        />
      </YStack>
      <Body>{unit}</Body>
      <Pressable
        testID={`${testID}-add`}
        accessibilityRole="button"
        accessibilityLabel="Add"
        onPress={onSubmit}
        style={({ pressed }) => ({
          minWidth: LOW_SHELF,
          minHeight: RACK_TOUCH,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? MUTED_OPACITY : 1,
        })}
      >
        <Body fontWeight="600" color="marker" pointerEvents="none">
          Add
        </Body>
      </Pressable>
    </XStack>
  )
}
