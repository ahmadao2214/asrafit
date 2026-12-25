import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  Pressable,
  type ViewStyle,
} from 'react-native'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import {
  groupWarmupPhases,
  warmupStepPrescription,
  type WarmupPhaseGroup,
  type WarmupStep,
} from '../../../hooks/useWarmupSequence'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { FeedbackFlag, type FeedbackOrigin } from '../../feedback'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  Display,
  Divider,
  MUTED_OPACITY,
  Overline,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  spaceActivates,
  useSystemRoles,
} from '../../system'
import { ExercisePicture } from './ExercisePicture'
import { ListCard, MIN_TOUCH, ROW_PRESS, TrainingScreen, WordsAndValue } from './TrainingParts'

export interface WarmupResult {
  skipped: boolean
  completedPhases: number
  totalPhases: number
}

export interface WarmupScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  steps: readonly WarmupStep[]
  minutes: number
  /** Which athlete the pictures draw (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  onComplete?: (result: WarmupResult) => void
  onBack?: () => void
  /** What feedback sent from the warm-up names. */
  feedback?: FeedbackOrigin
  testID?: string
}

function exerciseCount(count: number): string {
  return `${count} ${count === 1 ? 'exercise' : 'exercises'}`
}

/** The collapse after a tick: the card is already on screen and resizes, so ease-in-out. */
const COLLAPSE = LayoutAnimation.create(
  200,
  LayoutAnimation.Types.easeInEaseOut,
  LayoutAnimation.Properties.opacity
)
/** The check arrives: fast ease-out, from 0.8 scale, never from 0. */
const TICK_MS = 160
const TICK_EASING = Easing.bezier(0.32, 0.72, 0, 1)
/** The tick and the steps' pictures share one column, so step names line up under the phase name. */
const PICTURE = 40
/** 16pt card padding + the column + 12pt gap. */
const STEP_INDENT = 16 + PICTURE + 12

/** A 24pt ring that fills with a check in the marker colour once the phase is done. */
function PhaseTick({ done, animate }: { done: boolean; animate: boolean }) {
  const roles = useSystemRoles()
  const progress = useRef(new Animated.Value(done ? 1 : 0)).current
  const wasDone = useRef(done)

  useEffect(() => {
    if (done === wasDone.current) return
    wasDone.current = done
    progress.stopAnimation()
    // Only the tick moves; un-ticking is instant (exits stay quieter than entrances).
    if (done && animate) {
      progress.setValue(0)
      Animated.timing(progress, {
        toValue: 1,
        duration: TICK_MS,
        easing: TICK_EASING,
        useNativeDriver: Platform.OS !== 'web',
      }).start()
    } else {
      progress.setValue(done ? 1 : 0)
    }
  }, [done, animate, progress])

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] })

  return (
    <YStack
      width={24}
      height={24}
      rounded={12}
      borderWidth={done ? 2 : 1.5}
      borderColor={done ? roles.marker : hexWithAlpha(roles.words, DIVIDER_OPACITY)}
      items="center"
      justify="center"
      shrink={0}
      aria-hidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {done ? (
        <Animated.View style={{ opacity: progress, transform: [{ scale }] }}>
          <Check size={14} strokeWidth={3} color={roles.marker} />
        </Animated.View>
      ) : null}
    </YStack>
  )
}

function PhaseCard({
  group,
  phaseIndex,
  done,
  animate,
  onToggle,
  athlete,
  sport,
  scheme,
  testID,
}: {
  group: WarmupPhaseGroup
  phaseIndex: number
  done: boolean
  animate: boolean
  onToggle: () => void
  athlete?: Athlete
  sport: Sport | string
  scheme: Scheme
  testID: string
}) {
  const count = exerciseCount(group.steps.length)
  const label = done
    ? `${group.label}, done. Mark not done.`
    : `${group.label}, ${count}. Mark done.`

  return (
    <ListCard testID={`${testID}-phase-${phaseIndex}`}>
      <Pressable
        testID={`${testID}-phase-${phaseIndex}-toggle`}
        onPress={onToggle}
        {...spaceActivates(onToggle)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        aria-checked={done}
        accessibilityLabel={label}
        style={({ pressed }): ViewStyle => ({
          ...ROW_PRESS,
          minHeight: 56,
          paddingHorizontal: 16,
          paddingVertical: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          opacity: pressed ? MUTED_OPACITY : 1,
          cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
          backgroundColor: 'transparent',
          borderWidth: 0,
        })}
      >
        <YStack width={PICTURE} items="center" shrink={0}>
          <PhaseTick done={done} animate={animate} />
        </YStack>
        <WordsAndValue
          testID={`${testID}-phase-${phaseIndex}-words`}
          value={
            <Supporting numeric shrink={1} testID={`${testID}-phase-${phaseIndex}-status`}>
              {done ? 'Done' : count}
            </Supporting>
          }
        >
          <Body fontWeight="600" opacity={done ? MUTED_OPACITY : 1}>
            {group.label}
          </Body>
        </WordsAndValue>
      </Pressable>

      {done
        ? null
        : group.steps.map(({ step, index }) => (
            <YStack key={`${step.exerciseId}-${step.orderIndex}-${index}`}>
              {/* Hairline starts under the phase name, so the steps read as its children. */}
              <YStack pl={STEP_INDENT - 16}>
                <Divider sport={sport} scheme={scheme} inset={16} />
              </YStack>
              <XStack
                testID={`${testID}-step-${index}`}
                minH={48}
                pl="$4"
                pr="$4"
                py="$1.5"
                gap="$3"
                items="center"
                accessible
                accessibilityLabel={`${step.name}, ${warmupStepPrescription(step)}`}
              >
                <ExercisePicture
                  slug={step.slug}
                  athlete={athlete}
                  scheme={scheme}
                  size={PICTURE}
                  testID={`${testID}-step-${index}-picture`}
                />
                <WordsAndValue
                  testID={`${testID}-step-${index}-words`}
                  value={
                    <Supporting numeric shrink={1}>
                      {warmupStepPrescription(step)}
                    </Supporting>
                  }
                >
                  <Body>{step.name}</Body>
                </WordsAndValue>
              </XStack>
            </YStack>
          ))}
    </ListCard>
  )
}

function WarmupScreenInner({
  sport,
  scheme,
  steps,
  minutes,
  athlete,
  onComplete,
  onBack,
  feedback,
  testID,
}: Required<Pick<WarmupScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<WarmupScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const reducedMotion = useReducedMotion()
  const animate = reducedMotion === false
  const groups = useMemo(() => groupWarmupPhases(steps), [steps])
  const totalPhases = Math.max(1, groups.length)
  const [donePhases, setDonePhases] = useState<ReadonlySet<string>>(() => new Set())

  const completedPhases = groups.filter((group) => donePhases.has(group.key)).length
  const allDone = groups.length > 0 && completedPhases === groups.length

  const metaParts = [minutes > 0 ? `~${minutes} min` : null, exerciseCount(steps.length)].filter(
    Boolean
  )

  const togglePhase = (key: string) => {
    if (animate) LayoutAnimation.configureNext(COLLAPSE)
    setDonePhases((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleSkip = () => {
    onComplete?.({ skipped: true, completedPhases, totalPhases })
  }

  const handleStartWorkout = () => {
    onComplete?.({ skipped: false, completedPhases, totalPhases })
  }

  const progress = `${completedPhases} of ${totalPhases} done`

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      testID={testID}
      footer={
        <ActionButton
          // The workout started at Start: this moves on to the lifts
          label="Continue Workout"
          accessibilityLabel={`Continue Workout, warm-up ${progress}`}
          onPress={handleStartWorkout}
          sport={sport}
          scheme={scheme}
          testID="warmup-complete"
        />
      }
    >
      <YStack gap="$2">
        <XStack items="center" justify="space-between" gap="$3" minH={MIN_TOUCH}>
          {onBack ? (
            <TextAction label="Back" onPress={onBack} testID={`${testID}-back`} />
          ) : (
            <XStack width={44} />
          )}
          <XStack items="center" gap="$2">
            {allDone ? null : (
              <TextAction
                label="Skip"
                accessibilityLabel="Skip warm-up"
                onPress={handleSkip}
                testID="warmup-skip"
              />
            )}
            {feedback ? <FeedbackFlag {...feedback} /> : null}
          </XStack>
        </XStack>
        <Display testID={`${testID}-title`}>Warm-up</Display>
        {metaParts.length > 0 ? (
          <Supporting numeric testID={`${testID}-meta`}>
            {metaParts.join(' · ')}
          </Supporting>
        ) : null}
      </YStack>

      <YStack gap="$2" testID={`${testID}-steps`}>
        <XStack items="center" justify="space-between" gap="$3">
          <Overline>Prep sequence</Overline>
          <Supporting
            numeric
            testID={`${testID}-progress`}
            accessibilityLiveRegion="polite"
            aria-live="polite"
          >
            {progress}
          </Supporting>
        </XStack>
        <YStack gap="$3">
          {groups.map((group, phaseIndex) => (
            <PhaseCard
              key={group.key || 'unphased'}
              group={group}
              phaseIndex={phaseIndex}
              done={donePhases.has(group.key)}
              animate={animate}
              onToggle={() => togglePhase(group.key)}
              athlete={athlete}
              sport={sport}
              scheme={scheme}
              testID={testID}
            />
          ))}
        </YStack>
      </YStack>
    </TrainingScreen>
  )
}

/**
 * Instrument-ground warm-up screen built on `components/system/`.
 * Each phase is a card the athlete taps to tick off (and taps again to undo);
 * a ticked phase collapses to its name. Skip and Continue Workout both report
 * how many phases were ticked.
 */
export function WarmupScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'warmup-screen',
  ...rest
}: WarmupScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <WarmupScreenInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
