import React, { useEffect } from 'react'
import { AccessibilityInfo, Platform, Pressable, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path, Rect } from 'react-native-svg'
import { XStack, YStack } from 'tamagui'
import type { HistoryLift } from '../../../lib/historyProgress'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE } from '../../../lib/typeScale'
import { FeedbackError } from '../../feedback/FeedbackParts'
import {
  Body,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  spaceActivates,
  systemRoles,
  useFontScale,
  useSystemRoles,
} from '../../system'

const ROW_HEIGHT = 60

function Tick({ on }: { on: boolean }) {
  const roles = useSystemRoles()
  const color = on ? roles.marker : hexWithAlpha(roles.words, MUTED_OPACITY)
  return (
    <Svg width={28} height={28} fill="none">
      <Rect
        x={3}
        y={3}
        width={22}
        height={22}
        rx={6}
        stroke={color as string}
        strokeWidth={on ? 2 : 1.5}
      />
      {on ? (
        <Path
          d="M8.5 14.5l4 4 7.5-9"
          stroke={color as string}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </Svg>
  )
}

function LiftChoice({
  lift,
  on,
  counted,
  onToggle,
  testID,
}: {
  lift: HistoryLift
  on: boolean
  counted: boolean
  onToggle: (exerciseId: string) => void
  testID: string
}) {
  const weeks = counted
    ? `Logged in ${lift.weeks} ${lift.weeks === 1 ? 'week' : 'weeks'}`
    : undefined
  return (
    <Pressable
      onPress={() => onToggle(lift.exerciseId)}
      accessibilityRole="checkbox"
      accessibilityLabel={weeks ? `${lift.name}. ${weeks}` : lift.name}
      accessibilityState={{ checked: on }}
      aria-checked={on}
      {...spaceActivates(() => onToggle(lift.exerciseId))}
      style={({ pressed }) => ({
        opacity: pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
      testID={testID}
    >
      <XStack minH={ROW_HEIGHT} py="$2" items="center" gap="$3" pointerEvents="none">
        <YStack flex={1} shrink={1}>
          <Body fontWeight="600" text="left">
            {lift.name}
          </Body>
          {weeks ? (
            <Supporting numeric text="left">
              {weeks}
            </Supporting>
          ) : null}
        </YStack>
        <Tick on={on} />
      </XStack>
    </Pressable>
  )
}

export interface ChooseLiftsSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** Every lift with a weight logged, most weeks first. */
  lifts: readonly HistoryLift[]
  /** The ticked ones. */
  chosen: readonly string[]
  /** The athlete had never chosen when it opened, so the ticks are the app's. */
  fresh: boolean
  /** False when some weeks didn't load, so the counts would be wrong. */
  counted: boolean
  onToggle: (exerciseId: string) => void
  /** Why the last tick went back. */
  note: string | null
  testID?: string
}

/** Which lifts History shows. Each tick saves at once. */
export function ChooseLiftsSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  lifts,
  chosen,
  fresh,
  counted,
  onToggle,
  note,
  testID = 'choose-lifts',
}: ChooseLiftsSheetProps) {
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const scale = Math.min(Math.max(1, useFontScale()), MAX_FONT_SCALE.running)
  // As tall as its rows, up to most of the screen
  const content = 130 + (36 + lifts.length * ROW_HEIGHT) * scale + insets.bottom
  const snap = Math.max(35, Math.min(85, Math.ceil((100 * content) / height)))

  // iOS has no live regions, so it is told; Android and web hear the alert
  useEffect(() => {
    if (open && note && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(note)
  }, [open, note])

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title="Choose lifts"
        snapPoints={[snap]}
        testID={testID}
        headerAction={
          <TextAction
            label="Done"
            color={systemRoles(sport, scheme).marker}
            onPress={() => onOpenChange(false)}
            testID={`${testID}-done`}
          />
        }
      >
        <YStack>
          {note ? (
            <FeedbackError testID={`${testID}-note`}>{note}</FeedbackError>
          ) : fresh ? (
            <Supporting mb="$2" testID={`${testID}-fresh`}>
              Starts with the three you log most.
            </Supporting>
          ) : null}
          {lifts.map((lift) => (
            <LiftChoice
              key={lift.exerciseId}
              lift={lift}
              on={chosen.includes(lift.exerciseId)}
              counted={counted}
              onToggle={onToggle}
              testID={`${testID}-${lift.exerciseId}`}
            />
          ))}
        </YStack>
      </SystemSheet>
    </SystemThemeProvider>
  )
}
