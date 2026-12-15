import React, { useMemo, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { ChevronLeft, ChevronRight } from '@tamagui/lucide-icons'
import { Text, XStack, YStack } from 'tamagui'
import { formatSeasonDate, MAX_SEASON_WEEKS, seasonStartForWeeks } from '../../../lib/firstRun'
import { monthGrid } from '../../../lib/firstRunStory'
import { boardSpecFor } from '../../../lib/sportBoards'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { Body, ChoiceRow, MUTED_OPACITY, Supporting, hexWithAlpha, systemRoles } from '../../system'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const
const DAY_ROW = 44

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
  /** Local ISO date `YYYY-MM-DD`, or `null` when "No set season" is chosen. */
  seasonStart: string | null
  onChangeSeasonStart: (next: string | null) => void
  /** Month shown, and the date a tap restores, when no season is set. */
  defaultDate?: string
  onContinue: () => void
  onBack?: () => void
  testID?: string
}

/**
 * First Run Step 2 of 5: a month calendar for the first game.
 * A date. No week-count chips.
 */
export function FirstRunSeasonScreen({
  sport,
  scheme,
  scorebug,
  seasonStart,
  onChangeSeasonStart,
  defaultDate = '2027-05-15',
  onContinue,
  onBack,
  testID = 'first-run-season-screen',
}: FirstRunSeasonScreenProps) {
  const slug = resolveSportSlug(sport)
  const spec = boardSpecFor(slug)
  const firstEventLabel = spec.firstEvent.toLowerCase()
  const roles = systemRoles(slug, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const hasDate = seasonStart !== null
  const anchor = seasonStart ?? defaultDate

  const now = useMemo(() => new Date(), [])
  const [month, setMonth] = useState(() => monthOf(anchor))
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

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={2}
      scorebug={{ ...scorebug, seasonStart, now: scorebug?.now ?? now }}
      boardVariant={hasDate ? 'stage2' : 'stage1'}
      title={`When is your ${firstEventLabel}?`}
      supporting="We pace Build, Train, and Sharpen around that date."
      primaryLabel="Continue"
      onPrimaryPress={onContinue}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$3" opacity={hasDate ? 1 : 0.72} testID="season-calendar">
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
                <View key={`empty-${index}`} style={{ width: `${100 / 7}%`, height: DAY_ROW }} />
              )
            }
            const disabled = cell.disabled || cell.iso > latest
            const selected = hasDate && cell.iso === seasonStart
            const label = new Date(month.y, month.m, cell.day).toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })
            return (
              <Pressable
                key={cell.iso}
                testID={`season-day-${cell.iso}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => onChangeSeasonStart(cell.iso)}
                style={{
                  width: `${100 / 7}%`,
                  height: DAY_ROW,
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
                }}
              >
                <YStack
                  width={DAY_ROW - 4}
                  height={DAY_ROW - 4}
                  rounded={999}
                  items="center"
                  justify="center"
                  borderWidth={selected ? 2 : 0}
                  borderColor={roles.marker}
                  bg="transparent"
                  pointerEvents="none"
                >
                  <Text
                    fontFamily="$body"
                    fontSize={TYPE_SCALE.body.size}
                    lineHeight={TYPE_SCALE.body.lineHeight}
                    fontWeight={selected ? '700' : '500'}
                    color={disabled ? mutedColor : selected ? roles.marker : roles.words}
                    fontVariant="tabular-nums"
                  >
                    {cell.day}
                  </Text>
                </YStack>
              </Pressable>
            )
          })}
        </View>

        {hasDate ? (
          <Supporting numeric testID="season-date-display">
            {formatSeasonDate(seasonStart)}
          </Supporting>
        ) : null}
      </YStack>

      <ChoiceRow
        sport={slug}
        scheme={scheme}
        label="No set season"
        supporting="Train year-round on a steady rhythm."
        selected={!hasDate}
        onPress={() => onChangeSeasonStart(hasDate ? null : anchor)}
        testID="season-choice-none"
      />
    </FirstRunShell>
  )
}
