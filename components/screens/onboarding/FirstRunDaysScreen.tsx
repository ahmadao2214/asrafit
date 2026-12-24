import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import {
  buildWeekdaySchedule,
  weekChanges,
  type Week1Session,
  type WeekdayRow,
  type WeekTemplate,
} from '../../../lib/firstRunPayoff'
import { questionRoom, shareRoom } from '../../../lib/firstRunStage'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DAY_FULL, DAY_SHORT, WEEK_ORDER } from '../../../lib/firstRunStory'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import {
  Body,
  Caption,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  Supporting,
  hexWithAlpha,
  systemRoles,
  type SystemColorRoles,
} from '../../system'
import { ChoicePressable } from './FirstRunChoice'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import { useStageWindow } from './FirstRunStage'

/** Weekdays in Monday-first order mapped to `0 = Sunday … 6 = Saturday` (`completeIntake`). */
export const TRAINING_WEEKDAYS = WEEK_ORDER.map((day) => ({
  day,
  short: DAY_SHORT[day].slice(0, 1),
  full: DAY_FULL[day],
}))

const KEEP_ONE = 'Keep at least one day.'
const NOT_IN_WEEK = 'Not in your week'
/** How long the last-day note stays. */
const NOTICE_MS = 4000

const TILE = 52
const TILE_GAP = 8
/** One row at standard text: a tile and the gap under it. The seven share the room. */
const PITCH = { min: 52, max: 76 } as const
/** Kept under the week for a workout that no longer fits. */
const DROPPED = 50
const ROW_GAP = 4
const SLIDE_MS = 220
const OUT = Easing.out(Easing.quad)

export interface FirstRunDaysScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** Selected weekdays (`0 = Sunday … 6 = Saturday`). */
  trainingDays: readonly number[]
  onChangeTrainingDays: (next: number[]) => void
  onContinue: () => void
  onBack?: () => void
  primaryLabel?: string
  /** The plan's real first week, once loaded. The rows stand on their own without it. */
  templates?: readonly WeekTemplate[] | null
  now?: Date
  testID?: string
}

const sessionsOf = (rows: readonly WeekdayRow[]) => rows.flatMap(({ session }) => session ?? [])

/**
 * One workout, lying over the rows. Taps go through it to the row. It keeps
 * its place in the week's order, so changing the days slides it to its new one.
 */
function WorkoutCard({
  session,
  row,
  pitch,
  change,
  notice,
  roles,
}: {
  session: Week1Session
  row: number
  pitch: number
  /** "Dec 22, was Wed", for a workout that isn't where it was. */
  change?: string
  notice: boolean
  roles: SystemColorRoles
}) {
  const reduced = useReducedMotion()
  const to = row * pitch
  const y = useSharedValue(to)
  const shown = useSharedValue(reduced === false ? 0 : 1)
  useEffect(() => {
    y.value = reduced === false ? withTiming(to, { duration: SLIDE_MS, easing: OUT }) : to
    shown.value = reduced === false ? withTiming(1, { duration: SLIDE_MS, easing: OUT }) : 1
  }, [to, reduced, y, shown])
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: y.value }],
  }))
  return (
    <Animated.View
      testID={`day-workout-${session.day}`}
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: TILE + TILE_GAP,
          right: 0,
          height: pitch - ROW_GAP,
          justifyContent: 'center',
          paddingHorizontal: 12,
          borderRadius: RADIUS_ROLES.container,
          backgroundColor: String(roles.instrumentBackground),
        },
        style,
      ]}
    >
      <Body fontWeight="600" lineHeight={20} numberOfLines={1}>
        {session.name}
      </Body>
      {notice ? (
        <Caption
          testID="training-days-keep-one"
          color="words"
          opacity={1}
          fontWeight="600"
          accessibilityLiveRegion="polite"
          aria-live="polite"
        >
          {KEEP_ONE}
        </Caption>
      ) : (
        <Caption
          numeric
          numberOfLines={1}
          adjustsFontSizeToFit
          testID={`day-workout-${session.day}-caption`}
        >
          {/* No length: it depends on the level, which Step 5 asks. */}
          {change ?? session.dateLabel}
        </Caption>
      )}
    </Animated.View>
  )
}

/**
 * The workouts that no longer fit, struck through under the week. The space
 * for them is always there for a screen reader, which is told as one lands.
 */
function DroppedWorkouts({ names }: { names: readonly string[] }) {
  const list = names.join(', ')
  const told = useRef(list)
  useEffect(() => {
    if (told.current === list) return
    told.current = list
    // Android and the web read the live region below.
    if (list && Platform.OS === 'ios')
      AccessibilityInfo.announceForAccessibility(`${NOT_IN_WEEK}: ${list}`)
  }, [list])
  return (
    <View accessibilityLiveRegion="polite" aria-live="polite">
      {list ? (
        <YStack
          testID="training-days-dropped"
          accessible
          accessibilityLabel={`${NOT_IN_WEEK}: ${list}`}
          pl={TILE + TILE_GAP + 12}
          pt="$2"
        >
          <Body
            testID="training-days-dropped-names"
            opacity={MUTED_OPACITY}
            textDecorationLine="line-through"
          >
            {list}
          </Body>
          <Caption>{NOT_IN_WEEK}</Caption>
        </YStack>
      ) : null}
    </View>
  )
}

/**
 * First Run step 3: the weekdays. Monday, Wednesday, and Friday start on.
 * Each row is one button for its day, and the week's workouts slide between the
 * rows as days go on and off. One that moved says where it was, and one that no
 * longer fits is struck through under the week, against the days the athlete
 * came to the step with. A selected day is a marker outline, never a filled
 * marker. The last selected day stays on.
 */
export function FirstRunDaysScreen({
  sport,
  scheme,
  scorebug,
  trainingDays,
  onChangeTrainingDays,
  onContinue,
  onBack,
  primaryLabel = 'Continue',
  templates,
  now,
  testID = 'first-run-days-screen',
}: FirstRunDaysScreenProps) {
  const slug = resolveSportSlug(sport)
  const roles = systemRoles(slug, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const window = useStageWindow()
  const room = questionRoom(window, useSafeAreaInsets(), true)
  const [mountedAt] = useState(() => new Date())
  const today = now ?? mountedAt
  // The days the step opened on. The stack keeps this screen mounted under the next ones, so
  // coming back to it takes the days that were kept.
  const [baseline, setBaseline] = useState(trainingDays)
  const latestDays = useRef(trainingDays)
  useEffect(() => {
    latestDays.current = trainingDays
  }, [trainingDays])
  useFocusEffect(useCallback(() => setBaseline(latestDays.current), []))
  const plan = { templates, now: today }
  const rows = buildWeekdaySchedule({ ...plan, trainingDays })
  const { notes, dropped } = weekChanges(
    sessionsOf(buildWeekdaySchedule({ ...plan, trainingDays: baseline })),
    sessionsOf(rows)
  )
  // Larger text needs a taller row than its share.
  const least = PITCH.min * Math.min(Math.max(window.fontScale, 1), MAX_FONT_SCALE.running)
  const pitch = shareRoom(room - DROPPED, 7, least, Math.max(least, PITCH.max))

  const [notice, setNotice] = useState<{ day: number } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const change = (next: number[]) => {
    setNotice(null)
    onChangeTrainingDays(next)
  }
  const toggleDay = (day: number) => {
    if (trainingDays.includes(day)) {
      if (trainingDays.length === 1) {
        setNotice({ day })
        AccessibilityInfo.announceForAccessibility(KEEP_ONE)
        return
      }
      change(trainingDays.filter((d) => d !== day))
      return
    }
    change([...trainingDays, day].sort((a, b) => a - b))
  }

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step="days"
      scorebug={{ ...scorebug, trainingDays }}
      title="Which days can you train?"
      supporting="Example order. You can move workouts later."
      primaryLabel={primaryLabel}
      onPrimaryPress={onContinue}
      primaryDisabled={trainingDays.length === 0}
      onBack={onBack}
      testID={testID}
    >
      <YStack>
        <YStack testID="training-days-grid">
          {TRAINING_WEEKDAYS.map((item, i) => {
            const { session } = rows[i]
            const selected = trainingDays.includes(item.day)
            const lastDay = selected && trainingDays.length === 1
            const note = session ? notes[session.slotIndex] : undefined
            return (
              <ChoicePressable
                key={item.day}
                testID={`day-toggle-${item.day}`}
                accessibilityRole="button"
                accessibilityLabel={item.full}
                accessibilityState={{ selected }}
                accessibilityValue={{
                  text: session
                    ? `${session.name}, ${session.dateLabel}${note ? `, ${note.change}` : ''}`
                    : 'Rest',
                }}
                accessibilityHint={lastDay ? 'Keep at least one day' : undefined}
                aria-pressed={selected}
                onPress={() => toggleDay(item.day)}
                style={{
                  width: '100%',
                  minWidth: 48,
                  minHeight: 48,
                  height: pitch - ROW_GAP,
                  marginBottom: ROW_GAP,
                  backgroundColor: 'transparent',
                  // The press shrinks toward the tile, so the tile keeps its edge.
                  transformOrigin: 'left center',
                }}
              >
                <XStack flex={1} gap={TILE_GAP} pointerEvents="none">
                  <View
                    testID={`day-toggle-${item.day}-tile`}
                    style={{
                      width: TILE,
                      borderRadius: RADIUS_ROLES.container,
                      borderWidth: selected ? 2 : 1,
                      borderColor: String(selected ? roles.marker : mutedColor),
                      backgroundColor: 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      testID={`day-toggle-${item.day}-label`}
                      fontFamily="$body"
                      fontSize={TYPE_SCALE.body.size}
                      lineHeight={TYPE_SCALE.body.lineHeight}
                      maxFontSizeMultiplier={MAX_FONT_SCALE.control}
                      fontWeight={selected ? '700' : '500'}
                      color={selected ? roles.marker : roles.words}
                      selectable={false}
                    >
                      {rows[i].short}
                    </Text>
                  </View>
                  {/* A workout lies over this room, from the layer below. */}
                  <YStack flex={1} justify="center" px={12}>
                    {session ? null : <Supporting text="left">Rest</Supporting>}
                  </YStack>
                </XStack>
              </ChoicePressable>
            )
          })}
          <View
            testID="training-days-workouts"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          >
            {rows.map(({ day, session }, row) =>
              session ? (
                <WorkoutCard
                  key={session.slotIndex}
                  session={session}
                  row={row}
                  pitch={pitch}
                  change={notes[session.slotIndex]?.caption}
                  notice={notice?.day === day && trainingDays.length === 1}
                  roles={roles}
                />
              ) : null
            )}
          </View>
        </YStack>
        <DroppedWorkouts names={dropped} />
      </YStack>
    </FirstRunShell>
  )
}
