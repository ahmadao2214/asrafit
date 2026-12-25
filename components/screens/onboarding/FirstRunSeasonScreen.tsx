import React, { useMemo, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import Svg from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronLeft, ChevronRight } from '@tamagui/lucide-icons'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useCurrentDate } from '../../../hooks/useCurrentDate'
import { MAX_SEASON_WEEKS, seasonStartForWeeks } from '../../../lib/firstRun'
import { dateHint } from '../../../lib/firstRunScreens'
import { questionRoom, shareRoom } from '../../../lib/firstRunStage'
import { monthGrid } from '../../../lib/firstRunStory'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { Body, MUTED_OPACITY, hexWithAlpha, systemRoles } from '../../system'
import { useRadioNavigation } from '../../system/useRadioNavigation'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { ChoiceCheck, ChoicePressable, MarkerStroke } from './FirstRunChoice'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import { useStageWindow } from './FirstRunStage'

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const
/** Six weeks of days share the room, no wider than a seventh of a phone. */
const DAY_ROW = { min: 44, max: 50 } as const
/** The month, the weekday letters, No date yet and the gaps. */
const AROUND_DAYS = 44 + 12 + 16 + 12 + 12 + 52

function monthOf(iso: string): { y: number; m: number } {
  const [y, m] = iso.split('-').map(Number)
  return { y, m: m - 1 }
}

function monthIndex(month: { y: number; m: number }): number {
  return month.y * 12 + month.m
}

export interface FirstRunSeasonScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** Local ISO date `YYYY-MM-DD`, `null` for "No date yet", `undefined` before an answer. */
  seasonStart: string | null | undefined
  onChangeSeasonStart: (next: string | null) => void
  onContinue: () => void
  onBack?: () => void
  primaryLabel?: string
  testID?: string
}

/**
 * One day. The athlete's date is circled with the coach's marker, like the
 * answers on the About step.
 */
function SeasonDay({
  iso,
  day,
  label,
  row,
  selected,
  disabled,
  pen,
  ink,
  onPress,
}: {
  iso: string
  day: number
  label: string
  row: number
  selected: boolean
  disabled: boolean
  pen: ColorTokens
  ink: ColorTokens
  onPress: () => void
}) {
  // A date that was already there keeps its circle; only a new one is drawn.
  const rested = useRef(selected)
  if (!selected) rested.current = false
  const color = String(pen)
  return (
    <ChoicePressable
      testID={`season-day-${iso}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: `${100 / 7}%`,
        height: row,
        alignItems: 'center',
        justifyContent: 'center',
        ...(disabled ? { cursor: 'auto' as const } : null),
      }}
    >
      {selected ? (
        <Svg
          testID={`season-day-${iso}-circle`}
          aria-hidden
          pointerEvents="none"
          style={{ position: 'absolute' }}
          width={(row * 58) / 48}
          height={row}
          viewBox="0 0 58 48"
        >
          <MarkerStroke
            d="M38 4C20 1.5 3.5 13 3.5 27C3.5 40 20 46 36 42.5C51 39 58.5 27 54 15.5C50 5.5 32 1.5 16 10"
            color={color}
            width={2.4}
            length={190}
            drawn={rested.current}
          />
          <MarkerStroke
            d="M44 7.5C31 3 15 8.5 8 20.5M19 40.5Q40 45.5 51.5 30"
            color={color}
            width={1.1}
            length={60}
            drawn={rested.current}
          />
        </Svg>
      ) : null}
      <Text
        fontFamily="$body"
        fontSize={TYPE_SCALE.body.size}
        lineHeight={TYPE_SCALE.body.lineHeight}
        fontWeight={selected ? '700' : '500'}
        color={selected ? pen : ink}
        fontVariant="tabular-nums"
        pointerEvents="none"
      >
        {day}
      </Text>
    </ChoicePressable>
  )
}

/**
 * First Run: the date the athlete trains for, on a month calendar. Nothing
 * comes picked. Continue waits for an answer, and "No date yet" is one.
 */
export function FirstRunSeasonScreen({
  sport,
  scheme,
  scorebug,
  seasonStart,
  onChangeSeasonStart,
  onContinue,
  onBack,
  primaryLabel = 'Continue',
  testID = 'first-run-season-screen',
}: FirstRunSeasonScreenProps) {
  const slug = resolveSportSlug(sport)
  const hint = dateHint(slug)
  const roles = systemRoles(slug, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const noDate = seasonStart === null

  const room = questionRoom(useStageWindow(), useSafeAreaInsets(), hint !== undefined)
  const dayRow = shareRoom(room - AROUND_DAYS, 6, DAY_ROW.min, DAY_ROW.max)

  const now = useCurrentDate()
  const [month, setMonth] = useState(() => {
    if (seasonStart) return monthOf(seasonStart)
    // Tomorrow is the first day to pick, so the month always has one.
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    return { y: tomorrow.getFullYear(), m: tomorrow.getMonth() }
  })
  const bounds = useMemo(() => {
    return {
      first: { y: now.getFullYear(), m: now.getMonth() },
      last: monthOf(seasonStartForWeeks(MAX_SEASON_WEEKS, now)),
    }
  }, [now])
  const latest = seasonStartForWeeks(MAX_SEASON_WEEKS, now)
  const canPrev = monthIndex(month) > monthIndex(bounds.first)
  const canNext = monthIndex(month) < monthIndex(bounds.last)
  const cells = monthGrid(month.y, month.m, now)
  const title = new Date(month.y, month.m, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })

  const shift = (by: number) => {
    const next = new Date(month.y, month.m + by, 1)
    setMonth({ y: next.getFullYear(), m: next.getMonth() })
  }

  const chooseNoDate = () => onChangeSeasonStart(null)
  const { rowRef, webProps } = useRadioNavigation(noDate, chooseNoDate)

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step="season"
      scorebug={{ ...scorebug, seasonStart, now: scorebug?.now ?? now }}
      title="What date are you training for?"
      supporting={hint}
      primaryLabel={primaryLabel}
      primaryDisabled={seasonStart === undefined}
      onPrimaryPress={onContinue}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$3" opacity={noDate ? 0.72 : 1} testID="season-calendar">
        <XStack items="center" justify="space-between">
          <Pressable
            testID="season-prev-month"
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            disabled={!canPrev}
            onPress={() => canPrev && shift(-1)}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: canPrev ? 1 : 0.3,
            }}
          >
            <ChevronLeft size={22} color={roles.words} />
          </Pressable>
          <Body numeric fontWeight="600" testID="season-month">
            {title}
          </Body>
          <Pressable
            testID="season-next-month"
            accessibilityRole="button"
            accessibilityLabel="Next month"
            disabled={!canNext}
            onPress={() => canNext && shift(1)}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: canNext ? 1 : 0.3,
            }}
          >
            <ChevronRight size={22} color={roles.words} />
          </Pressable>
        </XStack>

        <XStack>
          {WEEKDAYS.map((day, index) => (
            <Text
              key={`${day}-${index}`}
              flex={1}
              text="center"
              fontFamily="$body"
              fontSize={TYPE_SCALE.caption.size}
              lineHeight={TYPE_SCALE.caption.lineHeight}
              fontWeight="700"
              color={mutedColor}
            >
              {day}
            </Text>
          ))}
        </XStack>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((cell, index) => {
            if (!cell) {
              return (
                <View key={`empty-${index}`} style={{ width: `${100 / 7}%`, height: dayRow }} />
              )
            }
            const disabled = cell.disabled || cell.iso > latest
            const selected = cell.iso === seasonStart
            const label = new Date(month.y, month.m, cell.day).toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })
            return (
              <SeasonDay
                key={cell.iso}
                iso={cell.iso}
                day={cell.day}
                label={label}
                row={dayRow}
                selected={selected}
                disabled={disabled}
                pen={roles.marker}
                ink={disabled ? mutedColor : roles.words}
                onPress={() => onChangeSeasonStart(cell.iso)}
              />
            )
          })}
        </View>
      </YStack>

      <ChoicePressable
        ref={rowRef}
        testID="season-choice-none"
        role="radio"
        accessibilityRole="radio"
        accessibilityLabel="No date yet"
        accessibilityState={{ checked: noDate }}
        aria-checked={noDate}
        {...webProps}
        onPress={chooseNoDate}
        style={{
          minHeight: 52,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderRadius: RADIUS_ROLES.container,
          borderWidth: noDate ? 2 : 1,
          paddingHorizontal: noDate ? 15 : 16,
          borderColor: String(noDate ? roles.marker : mutedColor),
        }}
      >
        <Body fontWeight="600">No date yet</Body>
        <ChoiceCheck
          checked={noDate}
          fill={String(roles.marker)}
          ink={roles.boardSurface}
          border={String(mutedColor)}
        />
      </ChoicePressable>
    </FirstRunShell>
  )
}
