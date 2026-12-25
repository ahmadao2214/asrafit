import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native'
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
import { selectionFeedback } from '../../lib/haptics'
import {
  FULL_RULE,
  PER_SHELF,
  addWeights,
  countOf,
  isFull,
  rackSlots,
  rangeWords,
  removeWeights,
  setCount,
  sharedCount,
  slideTo,
  slotAt,
  slotLabel,
  startSlide,
  touchedWords,
  typedWeight,
  typedWeightRule,
  weightNumber,
  type OwnedWeights,
  type RackUnit,
  type Slide,
  type WeightKind,
} from '../../lib/homeRack'
import { FeedbackError, FeedbackField } from '../feedback/FeedbackParts'
import { Segmented } from '../screens/training/TrainingParts'
import {
  Body,
  Caption,
  MAX_SHEET_WIDTH,
  MUTED_OPACITY,
  Supporting,
  TextAction,
  hexWithAlpha,
  numeric,
  spaceActivates,
  useSystemRoles,
} from '../system'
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
const SLIDE_SLOP = 10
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

/** How a weight arrives: put down on the shelf, and with chalk when it is the only one. */
export type Landing = 'drop' | 'chalk' | null

function Slot({
  kind,
  lb,
  unit,
  count,
  width,
  height,
  scale,
  landing,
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
  landing: Landing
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
        <Caption
          numeric
          position="absolute"
          t={0}
          l={0}
          r={0}
          text="center"
          maxFontSizeMultiplier={1}
          pointerEvents="none"
        >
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

/** Only this may be under way at once: nothing, a slide, or a weight being typed. */
type Doing =
  | { step: 'idle' }
  | { step: 'sliding'; slide: Slide; at: number | null }
  | { step: 'typing'; text: string; error: string | null }
const IDLE: Doing = { step: 'idle' }

export interface WeightRackProps {
  kind: WeightKind
  value: OwnedWeights
  onChange: (next: OwnedWeights) => void
  /** What the numbers on the kettlebells are in. */
  unit: RackUnit
  /** Opens the adjustable dumbbell's own page. */
  onAdjustable: () => void
  testID: string
}

/**
 * A rack of dumbbells or kettlebells. Tap the ones you have, or slide across a set. Every weight
 * is a checkbox, so nothing here needs the slide.
 */
export function WeightRack({ kind, value, onChange, unit, onAdjustable, testID }: WeightRackProps) {
  const roles = useSystemRoles()
  const { width: windowWidth } = useWindowDimensions()
  const width = Math.min(MAX_SHEET_WIDTH, windowWidth) - 2 * GUTTER
  const scale = Math.min(1.2, (width - 2 * UPRIGHT) / DRAWN_WIDTH)
  const room = kind === 'kettlebell' && unit === 'kg' ? ROOM.kilograms : ROOM[kind]
  const cell = { width: (width - 2 * UPRIGHT) / PER_SHELF, height: room * scale }

  const [doing, setDoing] = useState<Doing>(IDLE)
  // The weights Pair and One apply to. A rack opened again starts with all of them.
  const [touched, setTouched] = useState<readonly number[]>(() => value.fixed.map(({ lb }) => lb))
  const [landed, setLanded] = useState<{ weights: readonly number[]; as: Landing }>()
  const slots = doing.step === 'sliding' ? doing.slide.slots : rackSlots(value, unit)
  const isAdjustable = kind === 'dumbbell'

  const add = (lb: number) => {
    onChange(addWeights(value, [lb], kind))
    setTouched([lb])
    setLanded({ weights: [lb], as: 'chalk' })
    selectionFeedback()
  }
  const toggle = (lb: number) => {
    if (slid.current) return
    if (!countOf(value, lb)) {
      if (!isFull(value)) add(lb)
      return
    }
    onChange(removeWeights(value, [lb]))
    setTouched([])
    setLanded(undefined)
    selectionFeedback()
  }

  const rackRef = useRef<ViewInstance>(null)
  const corner = useRef({ x: 0, y: 0 })
  const slid = useRef(false)
  const pointAt = (pageX: number, pageY: number) =>
    slotAt(
      { x: pageX - corner.current.x - UPRIGHT, y: pageY - corner.current.y },
      { width: cell.width, height: cell.height + SHELF },
      slots
    )
  const slideOver = (pageX: number, pageY: number, start?: { x: number; y: number }) => {
    let slide = doing.step === 'sliding' ? doing : null
    if (start) {
      const from = pointAt(start.x, start.y)
      if (from === null) return
      slide = { step: 'sliding', slide: startSlide(value, slots, from), at: null }
    }
    const to = pointAt(pageX, pageY)
    if (!slide || to === null || to === slide.at) return
    const next = slideTo(slide.slide, to, kind)
    onChange(next.owned)
    setTouched(next.touched)
    setLanded({ weights: next.touched, as: 'drop' })
    setDoing({ ...slide, at: to })
    selectionFeedback()
  }
  const endSlide = () => {
    setDoing(IDLE)
    setTimeout(() => (slid.current = false), AFTER_SLIDE_MS)
  }
  // The responder is made once; it always calls the latest of these
  const live = useRef({ slideOver, endSlide })
  live.current = { slideOver, endSlide }
  const slides = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => {
          rackRef.current?.measure((_x, _y, _width, _height, x, y) => (corner.current = { x, y }))
          return false
        },
        // Sideways only: up and down still scrolls the sheet
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Math.abs(g.dx) > SLIDE_SLOP && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: (event, g) => {
          slid.current = true
          const { pageX, pageY } = event.nativeEvent
          live.current.slideOver(pageX, pageY, { x: g.x0, y: g.y0 })
        },
        onPanResponderMove: (event) =>
          live.current.slideOver(event.nativeEvent.pageX, event.nativeEvent.pageY),
        onPanResponderRelease: () => live.current.endSlide(),
        onPanResponderTerminate: () => live.current.endSlide(),
        onPanResponderTerminationRequest: () => false,
      }),
    []
  )

  const typing = doing.step === 'typing' ? doing : null
  const submit = () => {
    if (!typing) return
    const lb = typedWeight(typing.text, unit)
    if (lb === null) return setDoing({ ...typing, error: typedWeightRule(unit) })
    if (!countOf(value, lb) && isFull(value)) return setDoing({ ...typing, error: FULL_RULE })
    add(lb)
    setDoing(IDLE)
  }

  const count = sharedCount(value, touched)
  const shelves = Array.from({ length: Math.ceil(slots.length / PER_SHELF) }, (_, i) =>
    slots.slice(i * PER_SHELF, (i + 1) * PER_SHELF)
  )

  return (
    <YStack testID={testID}>
      <XStack minH={RACK_TOUCH + 10} mb="$2" items="center" justify="space-between" gap="$3">
        {touched.length > 0 ? (
          <>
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
            <Segmented<CountChoice>
              options={COUNTS[kind]}
              value={count ? `${count}` : ''}
              onChange={(next) => onChange(setCount(value, touched, next === '2' ? 2 : 1))}
              label="How many"
              fitContent
              minTouch={RACK_TOUCH}
              testID={`${testID}-count`}
            />
          </>
        ) : (
          <Supporting testID={`${testID}-hint`}>Tap one. Slide for a set.</Supporting>
        )}
      </XStack>

      <View
        ref={rackRef}
        testID={`${testID}-shelves`}
        role="group"
        aria-label={kind === 'dumbbell' ? 'Dumbbells' : 'Kettlebells'}
        style={[
          { width, paddingHorizontal: UPRIGHT, marginBottom: SHELF },
          Platform.OS === 'web'
            ? ({ touchAction: 'pan-y', userSelect: 'none', cursor: 'pointer' } as object)
            : null,
        ]}
        {...slides.panHandlers}
      >
        <Upright side="left" />
        <Upright side="right" />
        {shelves.map((shelf) => (
          <YStack key={shelf[0]}>
            <XStack>
              {shelf.map((lb) => (
                <Slot
                  key={lb}
                  kind={kind}
                  lb={lb}
                  unit={unit}
                  count={countOf(value, lb)}
                  {...cell}
                  scale={scale}
                  landing={landed?.weights.includes(lb) ? landed.as : null}
                  onPress={() => toggle(lb)}
                  testID={`${testID}-${lb}`}
                />
              ))}
            </XStack>
            <Shelf />
          </YStack>
        ))}
        <XStack minH={LOW_SHELF} items="center">
          {typing ? (
            <OtherWeight
              text={typing.text}
              unit={unit}
              onChange={(text) =>
                setDoing({
                  step: 'typing',
                  text,
                  // Once wrong, it clears as soon as it is right
                  error: typedWeight(text, unit) === null ? typing.error : null,
                })
              }
              onSubmit={submit}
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
                label="Other weight"
                onPress={() => setDoing({ step: 'typing', text: '', error: null })}
                testID={`${testID}-other`}
              >
                <Plus size={18} color={roles.words} />
              </LowButton>
            </>
          )}
        </XStack>
        <Shelf />
      </View>
      {typing?.error ? (
        <FeedbackError testID={`${testID}-other-error`}>{typing.error}</FeedbackError>
      ) : null}
    </YStack>
  )
}

/** One of the two things on the lowest shelf. */
function LowButton({
  label,
  accessibilityLabel = label,
  isSet = false,
  onPress,
  children,
  testID,
}: {
  label: string
  accessibilityLabel?: string
  isSet?: boolean
  onPress: () => void
  children: ReactNode
  testID: string
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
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
  testID,
}: {
  text: string
  unit: RackUnit
  onChange: (text: string) => void
  onSubmit: () => void
  testID: string
}) {
  return (
    <XStack flex={1} items="center" justify="center" gap="$3" px="$2" py="$1.5">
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
            onSubmitEditing: onSubmit,
          }}
          testID={`${testID}-field`}
        />
      </YStack>
      <Body>{unit}</Body>
      <TextAction label="Add" onPress={onSubmit} testID={`${testID}-add`} />
    </XStack>
  )
}
