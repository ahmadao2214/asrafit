import React, { useRef, type ReactNode } from 'react'
import { Platform, Pressable, View, type ViewStyle } from 'react-native'
import { Check, Minus, Plus } from '@tamagui/lucide-icons'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import type { RowWeight } from '../../../lib/rowWeight'
import type { Scheme } from '../../../lib/sportTokens'
import {
  Body,
  hexWithAlpha,
  markerInk,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  Supporting,
  TextAction,
  useFontScale,
  useScaledType,
  useSystemRoles,
} from '../../system'
import { WeightMark } from '../../equipment/FlatWeight'
import { Arrive } from './Arrive'
import { ExercisePicture, ROW_PICTURE } from './ExercisePicture'
import { GRIP_WIDTH } from './MovableRows'
import { ROW_PRESS } from './TrainingParts'

export const ROW_HEIGHT = 52
/** A row reaches this far past the screen's gutter, so its picture and its sets line up with the text above and below. */
const OVERHANG = 8
const PICTURE_GAP = 12
/** From this text size what stands at a row's end goes under the name, which needs the width. */
export const LARGE_TEXT = 1.3
const HAIR = 0.16

/** The name, 16/20: two lines of a long name still fit a row. */
const NAME = { fontWeight: '600', lineHeight: 20 } as const
const LINE = { numeric: true, lineHeight: 18 } as const

/** The sets and reps at a row's end. */
function Dose({
  text,
  look,
  testID,
}: {
  text: string
  /** `mine`: set by the athlete. `extra`: added past the full plan, in the overtime colour. */
  look: 'planned' | 'mine' | 'extra' | 'read'
  testID: string
}) {
  const roles = useSystemRoles()
  const still = useReducedMotion() !== false
  const first = useRef(text)
  const isExtra = look === 'extra'
  const box: ViewStyle =
    look === 'read'
      ? {}
      : {
          backgroundColor: (isExtra ? roles.marker : roles.boardSurface) as string,
          borderRadius: 10,
          paddingVertical: 4,
          paddingHorizontal: 8,
          // Drawn in every look, so a box never changes size
          borderWidth: 1.5,
          borderColor: (look === 'mine'
            ? roles.words
            : isExtra
              ? roles.marker
              : roles.boardSurface) as string,
        }
  return (
    <View style={box} testID={testID}>
      <Arrive key={text} still={still || first.current === text} from={0.2} rise={5} duration={180}>
        <Body
          numeric
          fontWeight="600"
          color={isExtra ? markerInk(roles.sport, roles.scheme) : roles.words}
          whiteSpace="nowrap"
        >
          {text}
        </Body>
      </Arrive>
    </View>
  )
}

/** A weight with its drawing: the number in full, or the effort where there is no number. */
export function DrawnWeight({
  weight,
  ground,
  testID,
}: {
  weight: RowWeight
  /** What it stands on. */
  ground: ColorTokens
  testID?: string
}) {
  const roles = useSystemRoles()
  const { kind, lb, plan, text } = weight
  return (
    <XStack items="center" gap="$1.5" testID={testID}>
      {kind ? (
        <YStack mt={-3}>
          <WeightMark kind={kind} lb={lb} plan={plan} ground={ground as string} />
        </YStack>
      ) : null}
      <Supporting
        {...LINE}
        whiteSpace="nowrap"
        {...(lb ? { color: roles.words, opacity: 1, fontWeight: '500' as const } : null)}
      >
        {text}
      </Supporting>
    </XStack>
  )
}

export interface WorkoutRowProps {
  slug?: string
  name: string
  /** Under the name. Empty for nothing. */
  line: string
  /** After the line: the weight of theirs to pick up. */
  drawn?: RowWeight
  /** The rest in `line` was set by the athlete. */
  isRestMine?: boolean
  dose: string
  look: 'planned' | 'mine' | 'extra' | 'read'
  /** Left out of the workout. */
  isOff?: boolean
  isDone?: boolean
  spoken: string
  athlete?: Athlete
  scheme: Scheme
  /** Its grip, where it can be moved. */
  grip?: ReactNode
  isHeld?: boolean
  /** Undefined where the row opens a page instead of itself. */
  isOpen?: boolean
  onPress?: () => void
  /** Under the row while it is open. */
  children?: ReactNode
  testID: string
}

/** One exercise: its picture, what to do, and under it, once it is open, what can be changed. */
export function WorkoutRow({
  slug,
  name,
  line,
  drawn,
  isRestMine = false,
  dose,
  look,
  isOff = false,
  isDone = false,
  spoken,
  athlete,
  scheme,
  grip,
  isHeld = false,
  isOpen,
  onPress,
  children,
  testID,
}: WorkoutRowProps) {
  const roles = useSystemRoles()
  const isLarge = useFontScale() >= LARGE_TEXT
  const isUnder = isLarge && !isDone
  const isLifted = isHeld || isOpen
  const ground = isLifted ? roles.boardSurface : roles.instrumentBackground
  const [rest, ...others] = line.split(' · ')
  const end = isDone ? (
    <YStack width={28} items="flex-end">
      <Check size={20} color={roles.words} />
    </YStack>
  ) : isOpen ? null : (
    <Dose text={dose} look={isOff ? 'read' : look} testID={`${testID}-dose`} />
  )
  return (
    <YStack mx={-OVERHANG} rounded={14} bg={ground} testID={testID}>
      <XStack items="stretch" minH={ROW_HEIGHT}>
        {grip}
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          accessibilityState={isOpen === undefined ? undefined : { expanded: isOpen }}
          aria-expanded={isOpen}
          style={({ pressed }): ViewStyle => ({
            ...ROW_PRESS,
            flex: 1,
            minWidth: 0,
            justifyContent: 'center',
            paddingLeft: grip ? 0 : OVERHANG,
            // A box ends at the row's edge, bare text at the gutter
            paddingRight: look === 'read' || isDone || isOff || isOpen || isLarge ? OVERHANG : 0,
            opacity: pressed ? MUTED_OPACITY : 1,
          })}
          testID={`${testID}-press`}
        >
          <XStack items="center" gap={PICTURE_GAP} pointerEvents="none">
            <YStack opacity={isOff ? 0.45 : 1}>
              <ExercisePicture
                slug={slug}
                athlete={athlete}
                scheme={scheme}
                testID={`${testID}-picture`}
              />
            </YStack>
            <YStack flex={1} minW={0} py="$0.75" {...(isLarge ? { gap: '$1' } : null)}>
              <Body {...NAME} opacity={isOff ? MUTED_OPACITY : 1} testID={`${testID}-name`}>
                {name}
              </Body>
              {line || drawn ? (
                <XStack items="center" columnGap={10} flexWrap="wrap">
                  {line ? (
                    <Supporting {...LINE} testID={`${testID}-line`}>
                      {isRestMine ? (
                        <>
                          <Text color={roles.words} fontWeight="600">
                            {rest}
                          </Text>
                          {others.length > 0 ? ` · ${others.join(' · ')}` : ''}
                        </>
                      ) : (
                        line
                      )}
                    </Supporting>
                  ) : null}
                  {drawn ? (
                    <DrawnWeight weight={drawn} ground={ground} testID={`${testID}-weight`} />
                  ) : null}
                </XStack>
              ) : null}
              {isUnder && end ? <XStack>{end}</XStack> : null}
            </YStack>
            {isUnder ? null : end}
          </XStack>
        </Pressable>
      </XStack>
      {isOpen ? children : null}
      {isHeld ? (
        <YStack
          position="absolute"
          t={0}
          r={0}
          b={0}
          l={0}
          rounded={14}
          borderWidth={2}
          borderColor={roles.words}
          pointerEvents="none"
        />
      ) : null}
    </YStack>
  )
}

// ── What an open row holds ─────────────────────────────────────────────────

const INDENT = GRIP_WIDTH + ROW_PICTURE + PICTURE_GAP

/** "Sets − 4 +": a name, a number, and a button on each side. */
function Stepper({
  label,
  value,
  spokenValue,
  color,
  canLess,
  canMore,
  onStep,
  testID,
}: {
  label: string
  value: string
  spokenValue: string
  color: ColorTokens
  /** A button at its limit still answers: the note says why it did nothing. */
  canLess: boolean
  canMore: boolean
  onStep: (by: 1 | -1) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const type = useScaledType({ size: 24, lineHeight: 28 }, MAX_FONT_SCALE.display)
  const button = (by: 1 | -1, can: boolean) => {
    const Icon = by > 0 ? Plus : Minus
    return (
      <Pressable
        onPress={() => onStep(by)}
        // The row's adjustable below says the same to a screen reader
        aria-hidden={Platform.OS !== 'web'}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        accessibilityRole="button"
        accessibilityLabel={`${by > 0 ? 'More' : 'Less'} ${label.toLowerCase()}`}
        style={({ pressed }): ViewStyle => ({
          width: 48,
          height: 48,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? (hexWithAlpha(roles.words, HAIR) as string) : 'transparent',
          opacity: can ? 1 : 0.32,
        })}
        testID={`${testID}-${by > 0 ? 'more' : 'less'}`}
      >
        <Icon size={20} color={roles.words} />
      </Pressable>
    )
  }
  return (
    <XStack
      items="center"
      justify="space-between"
      minH={48}
      {...(Platform.OS === 'web'
        ? { role: 'group' as const, 'aria-label': `${label}, ${spokenValue}` }
        : {
            accessible: true,
            accessibilityRole: 'adjustable' as const,
            accessibilityLabel: label,
            accessibilityValue: { text: spokenValue },
            accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
            onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) =>
              onStep(nativeEvent.actionName === 'increment' ? 1 : -1),
          })}
      testID={testID}
    >
      <Body>{label}</Body>
      <XStack items="center">
        {button(-1, canLess)}
        <Text
          width={60}
          text="center"
          fontFamily="$display"
          fontWeight="700"
          fontSize={type.fontSize}
          lineHeight={type.lineHeight}
          maxFontSizeMultiplier={MAX_FONT_SCALE.display}
          color={color}
          style={{ fontVariant: ['tabular-nums'] }}
          testID={`${testID}-value`}
        >
          {value}
        </Text>
        {button(1, canMore)}
      </XStack>
    </XStack>
  )
}

export interface RowStep {
  value: string
  spoken: string
  canLess: boolean
  canMore: boolean
}

export interface RowControlsProps {
  name: string
  /** The dial added it: its numbers are in the overtime colour until the athlete changes it. */
  isExtra: boolean
  sets: RowStep
  /** None with one set: there is nothing to rest between. */
  rest: RowStep | null
  onSets: (by: 1 | -1) => void
  onRest: (by: 1 | -1) => void
  /** The cooldown has no swap. */
  onSwap?: () => void
  onHowTo?: () => void
  onRemove?: () => void
  /** Once a set is logged there is no taking it out, only skipping what is left. */
  onSkipRest?: () => void
  testID: string
}

/** Sets, rest, and what else can be done with one exercise. */
export function RowControls({
  name,
  isExtra,
  sets,
  rest,
  onSets,
  onRest,
  onSwap,
  onHowTo,
  onRemove,
  onSkipRest,
  testID,
}: RowControlsProps) {
  const roles = useSystemRoles()
  const isLarge = useFontScale() >= LARGE_TEXT
  const color = isExtra ? roles.marker : roles.words
  const step = ({ value, spoken, canLess, canMore }: RowStep) => ({
    value,
    spokenValue: spoken,
    canLess,
    canMore,
    color,
  })
  return (
    // Large text needs the width more than the line under the name
    <YStack pl={isLarge ? GRIP_WIDTH : INDENT}>
      <Stepper label="Sets" {...step(sets)} onStep={onSets} testID={`${testID}-sets`} />
      {rest ? (
        <Stepper label="Rest" {...step(rest)} onStep={onRest} testID={`${testID}-rest`} />
      ) : null}
      <XStack justify="space-between" pr={OVERHANG} pb="$1" flexWrap="wrap" columnGap="$3">
        {onSwap ? (
          <TextAction
            label="Swap"
            accessibilityLabel={`Swap ${name}`}
            onPress={onSwap}
            testID={`${testID}-swap`}
          />
        ) : null}
        {onHowTo ? (
          <TextAction
            label="How to"
            accessibilityLabel={`How to do ${name}`}
            onPress={onHowTo}
            testID={`${testID}-how-to`}
          />
        ) : null}
        {onRemove ? (
          <TextAction
            label="Remove"
            accessibilityLabel={`Remove ${name}`}
            onPress={onRemove}
            testID={`${testID}-remove`}
          />
        ) : null}
        {onSkipRest ? (
          <TextAction
            label="Skip remaining sets"
            accessibilityLabel={`Skip the remaining sets of ${name}`}
            onPress={onSkipRest}
            testID={`${testID}-skip-rest`}
          />
        ) : null}
      </XStack>
    </YStack>
  )
}

/** The warm-up, as one row that opens its drills. */
export function WarmupRow({
  minutes,
  isDone = false,
  indent,
  onPress,
  testID,
}: {
  /** "11 min", or "Skipped". */
  minutes: string
  isDone?: boolean
  /** In line with the pictures of rows that have a grip. */
  indent: boolean
  onPress?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const isOff = minutes === 'Skipped'
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Warm-up. ${isDone ? 'Done' : minutes}`}
      style={({ pressed }) => ({ ...ROW_PRESS, opacity: pressed ? MUTED_OPACITY : 1 })}
      testID={testID}
    >
      <XStack
        minH={ROW_HEIGHT}
        items="center"
        justify="space-between"
        gap="$3"
        pl={indent ? GRIP_WIDTH - OVERHANG : 0}
        opacity={isOff ? MUTED_OPACITY : 1}
        pointerEvents="none"
      >
        <Body fontWeight="500">Warm-up</Body>
        {isDone ? (
          <Check size={20} color={roles.words} />
        ) : (
          <Body numeric fontWeight="500">
            {minutes}
          </Body>
        )}
      </XStack>
    </Pressable>
  )
}
