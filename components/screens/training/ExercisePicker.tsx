import React, { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Platform, Pressable, TextInput, type ViewStyle } from 'react-native'
import { ChevronLeft, ChevronRight, Search } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import {
  bestPicks,
  findPicks,
  openChoices,
  PICK_GROUPS,
  pickCost,
  picksInGroup,
} from '../../../lib/exercisePicks'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { rowWeight } from '../../../lib/rowWeight'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { Draft, DraftRow, Workout } from '../../../lib/workoutDraft'
import { detailOf, type Editing } from '../../../lib/workoutEditing'
import { pickCostText } from '../../../lib/workoutScreenText'
import {
  Body,
  hexWithAlpha,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  TextAction,
  useFontScale,
  useSystemRoles,
} from '../../system'
import { ExercisePicture } from './ExercisePicture'
import { ROW_PRESS } from './TrainingParts'
import { DrawnWeight, LARGE_TEXT } from './WorkoutRow'

const PICTURE = 56
const ICON = 20

export interface ExercisePickerProps {
  sport: Sport | string
  scheme: Scheme
  athlete?: Athlete
  open: boolean
  workout: Workout
  draft: Draft
  /** What each exercise takes here. */
  details: Editing['details']
  /** The row to swap. Without one, the pick is added. */
  row?: DraftRow
  onPick: (slug: string) => void
  onClose: () => void
}

/**
 * Another exercise for this workout: six that suit the day, every group, and a
 * search. Each says what it does to the time.
 */
export function ExercisePicker({
  sport,
  scheme,
  athlete,
  open,
  workout,
  draft,
  details,
  row,
  onPick,
  onClose,
}: ExercisePickerProps) {
  const [group, setGroup] = useState<number | null>(null)
  const [typed, setTyped] = useState('')
  // Typing stays quick: the list follows when there is time
  const search = useDeferredValue(typed).trim()
  useEffect(() => {
    if (open) return
    setGroup(null)
    setTyped('')
  }, [open])
  const title = row ? `Swap ${row.name}` : 'Add exercise'
  const page = search ? 'search' : group === null ? 'picks' : `group-${group}`
  return (
    <SystemSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      sport={sport}
      scheme={scheme}
      title={title}
      snapPoints={[88]}
      keyboardSnapPoints={[88]}
      headerAction={
        <TextAction
          label="Close"
          accessibilityLabel={`Close ${title}`}
          onPress={onClose}
          testID="workout-picker-close"
        />
      }
      pinned={<SearchField value={typed} onChange={setTyped} />}
      page={page}
      testID="workout-picker"
    >
      {open ? (
        <Picks
          {...{ workout, draft, details, row, search, group, scheme, athlete }}
          onGroup={setGroup}
          onPick={onPick}
        />
      ) : null}
    </SystemSheet>
  )
}

function SearchField({ value, onChange }: { value: string; onChange: (typed: string) => void }) {
  const roles = useSystemRoles()
  return (
    <YStack mb="$2">
      <TextInput
        value={value}
        onChangeText={onChange}
        inputMode="search"
        returnKeyType="search"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        clearButtonMode="while-editing"
        placeholder="Search"
        placeholderTextColor={hexWithAlpha(roles.words, MUTED_OPACITY)}
        selectionColor={roles.marker}
        accessibilityLabel="Search exercises"
        style={{
          minHeight: 48,
          paddingVertical: 12,
          paddingLeft: ICON + 24,
          paddingRight: 12,
          borderRadius: RADIUS_ROLES.container,
          backgroundColor: roles.boardSurface as string,
          color: roles.words as string,
          fontFamily: 'PlusJakartaSans',
          // Under 16, a phone's browser zooms in on focus
          fontSize: 16,
        }}
        testID="workout-picker-search"
      />
      <YStack position="absolute" l={12} t={0} b={0} justify="center" pointerEvents="none">
        <Search size={ICON} color={roles.words} opacity={MUTED_OPACITY} />
      </YStack>
    </YStack>
  )
}

function Picks({
  workout,
  draft,
  details,
  row,
  search,
  group,
  scheme,
  athlete,
  onGroup,
  onPick,
}: Pick<
  ExercisePickerProps,
  'workout' | 'draft' | 'details' | 'row' | 'scheme' | 'athlete' | 'onPick'
> & {
  search: string
  group: number | null
  onGroup: (group: number | null) => void
}) {
  const roles = useSystemRoles()
  const isLarge = useFontScale() >= LARGE_TEXT
  const can = useMemo(() => openChoices(workout, draft), [workout, draft])
  const best = useMemo(() => bestPicks(workout, draft, row), [workout, draft, row])
  const list = useMemo(() => {
    const found = search ? findPicks(can, search) : group === null ? best : picksInGroup(can, group)
    return found.map(({ slug, name }) => {
      const cost = pickCost(workout, draft, slug, row)
      // The weight they would use, so a light one is seen before it is picked
      const weight = rowWeight(detailOf({ workout, details }, draft, { id: row?.id ?? '', slug }))
      return {
        slug,
        name,
        weight: weight?.lb ? weight : null,
        cost: 'refused' in cost ? '' : pickCostText(cost.minutes),
      }
    })
  }, [can, best, search, group, workout, draft, details, row])
  const picks = list.map(({ slug, name, weight, cost }) => (
    <PickerRow
      key={slug}
      label={[name, weight?.spoken, cost].filter(Boolean).join('. ')}
      onPress={() => onPick(slug)}
      testID={`workout-pick-${slug}`}
    >
      <ExercisePicture slug={slug} athlete={athlete} scheme={scheme} size={PICTURE} />
      <YStack
        flex={1}
        {...(isLarge ? null : { flexDirection: 'row' as const, items: 'center' as const })}
        gap={isLarge ? 0 : '$3'}
      >
        <YStack flex={isLarge ? undefined : 1} gap={2}>
          <Body fontWeight="500">{name}</Body>
          {weight ? (
            <XStack>
              <DrawnWeight
                weight={weight}
                ground={roles.instrumentBackground}
                testID={`workout-pick-${slug}-weight`}
              />
            </XStack>
          ) : null}
        </YStack>
        {cost ? (
          <Supporting numeric shrink={0} whiteSpace="nowrap">
            {cost}
          </Supporting>
        ) : null}
      </YStack>
    </PickerRow>
  ))

  if (search) {
    return picks.length > 0 ? (
      <YStack>{picks}</YStack>
    ) : (
      <Body opacity={MUTED_OPACITY} accessibilityLiveRegion="polite" testID="workout-picker-none">
        {`No match for “${search}”.`}
      </Body>
    )
  }
  if (group !== null) {
    return (
      <YStack>
        <PickerRow
          label={`Back to all exercises from ${PICK_GROUPS[group].name}`}
          onPress={() => onGroup(null)}
          testID="workout-picker-back"
        >
          <ChevronLeft size={ICON} color={roles.words} />
          <Body fontWeight="600">{PICK_GROUPS[group].name}</Body>
        </PickerRow>
        {picks}
      </YStack>
    )
  }
  return (
    <YStack>
      {picks}
      <Supporting pt="$3" pb="$1" accessibilityRole="header">
        All exercises
      </Supporting>
      {PICK_GROUPS.map(({ name }, i) =>
        picksInGroup(can, i).length > 0 ? (
          <PickerRow
            key={name}
            label={name}
            onPress={() => onGroup(i)}
            testID={`workout-picker-group-${i}`}
          >
            <Body fontWeight="500" flex={1}>
              {name}
            </Body>
            <ChevronRight size={ICON} color={roles.words} opacity={MUTED_OPACITY} />
          </PickerRow>
        ) : null
      )}
    </YStack>
  )
}

function PickerRow({
  label,
  onPress,
  children,
  testID,
}: {
  label: string
  onPress: () => void
  children: React.ReactNode
  testID: string
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }): ViewStyle => ({
        ...ROW_PRESS,
        opacity: pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
      testID={testID}
    >
      <XStack minH={52} py="$1" gap="$3" items="center" pointerEvents="none">
        {children}
      </XStack>
    </Pressable>
  )
}
