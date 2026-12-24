import React from 'react'
import { useWindowDimensions, View } from 'react-native'
import { ChevronLeft } from '@tamagui/lucide-icons'
import { Text, XStack, YStack } from 'tamagui'
import {
  gearCellValue,
  seasonCellLabel,
  seasonCellValue,
  shortSportName,
} from '../../../lib/firstRunScorebug'
import { EQUIPMENT_CHOICES, stepCount, type FirstRunQuestion } from '../../../lib/firstRunScreens'
import {
  SCOREBUG_FONT_CAP,
  SCOREBUG_LABEL,
  SCOREBUG_SHARE,
  SCOREBUG_VALUE,
  scorebugHeight,
  scorebugRows,
  scorebugScale,
  scorebugTile,
} from '../../../lib/firstRunStage'
import { positionChoice } from '../../../lib/positions'
import { boardSpecFor } from '../../../lib/sportBoards'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { EquipmentPreset } from '../../../lib/trainingEquipment'
import type { AgeGroup } from '../../../types'
import {
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  hexWithAlpha,
  markerInk,
  useFontScale,
  useScaledType,
  useSystemRoles,
} from '../../system'
import { ChoicePressable } from './FirstRunChoice'

/** Back's chevron. The icon's own side bearings come off, so it sits beside the step. */
const CHEVRON = 20
/** The bar clips what it holds, so on web a focused button's ring sits inside it. */
const RING_INSET = -3
const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] }

export interface FirstRunScorebugSummary {
  /** The sport asks for a position, so the First Run has one more step. */
  asksPosition?: boolean
  /** An id in `lib/positions`, `null` for "Not sure yet", `undefined` before that step. */
  position?: string | null
  /** Local ISO YYYY-MM-DD when a season date is picked, `null` for open season, `undefined` before Step 2. */
  seasonStart?: string | null
  /** Selected weekday indexes (`0 = Sun … 6 = Sat`) once answered. */
  trainingDays?: readonly number[]
  /** The equipment choice once answered. */
  equipmentPreset?: EquipmentPreset | null
  /** Selected age group once answered. */
  ageGroup?: AgeGroup | null
  /** Reference date for computing weeks/days until `seasonStart`. */
  now?: Date
  /** Opens an answered question. Without it the cells only show their answers. */
  onOpenQuestion?: (question: FirstRunQuestion) => void
}

export interface FirstRunScorebugProps extends FirstRunScorebugSummary {
  sport: Sport | string
  scheme: Scheme
  step: FirstRunQuestion
  /** The step tile's press. */
  onBack?: () => void
  testID?: string
  stepTestID?: string
}

interface Cell {
  key: keyof typeof SCOREBUG_SHARE
  /** The questions whose answer it shows, and the one its press opens. */
  asks: readonly FirstRunQuestion[]
  opens: FirstRunQuestion
  label: string
  value: string
  /** The question and its answer for a screen reader. No answer yet: undefined. */
  says: string
  answer: string | undefined
}

/**
 * Broadcast Scorebug header for the First Run.
 * One row at standard text; larger text makes it taller, and two rows where one is too narrow: [1/6] | SPORT | 1ST GAME | DAYS | GEAR | AGE.
 * Fills live as each answer is locked, with a 3px marker underline on the active step. An answered cell opens its question, and the step tile goes back.
 */
export function FirstRunScorebug({
  sport,
  scheme,
  step,
  asksPosition = false,
  position,
  seasonStart,
  trainingDays,
  equipmentPreset,
  ageGroup,
  now,
  onOpenQuestion,
  onBack,
  testID = 'first-run-progress',
  stepTestID = 'first-run-step',
}: FirstRunScorebugProps) {
  const fontScale = useFontScale()
  const { width } = useWindowDimensions()
  const height = scorebugHeight({ width, fontScale })
  const twoRows = scorebugRows({ width, fontScale }) === 2
  const labelType = useScaledType(SCOREBUG_LABEL, SCOREBUG_FONT_CAP)
  const valueType = useScaledType(SCOREBUG_VALUE, SCOREBUG_FONT_CAP)
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })
  const tileInk = markerInk(slug, scheme)

  const borderColor = hexWithAlpha(String(roles.words), DIVIDER_OPACITY)
  const referenceNow = now ?? new Date()

  const { name, firstEvent } = boardSpecFor(slug)
  const seasonValue = seasonCellValue(seasonStart, referenceNow)
  // Once the position is up, the sport moves to the label and the position takes its place.
  const choice = asksPosition && step !== 'sport' ? positionChoice(slug, position) : null
  const choosing = step === 'position' && position === undefined
  const count = stepCount(step, asksPosition)
  const cells: Cell[] = [
    {
      key: 'sport',
      asks: ['sport', 'position'],
      opens: asksPosition && position !== undefined ? 'position' : 'sport',
      label: choice || choosing ? shortSportName(slug) : 'SPORT',
      value: choosing ? '—' : (choice?.short ?? shortSportName(slug)),
      says: 'Sport',
      answer: choice ? `${name}, ${choice.name}` : name,
    },
    {
      key: 'season',
      asks: ['season'],
      opens: 'season',
      label: seasonCellLabel(slug),
      value: seasonValue,
      says: firstEvent,
      answer:
        seasonStart === null
          ? 'No set season'
          : seasonStart &&
            (/^\d/.test(seasonValue) ? 'in ' : '') +
              seasonValue.toLowerCase().replace('wk', 'week'),
    },
    {
      key: 'days',
      asks: ['days'],
      opens: 'days',
      label: 'DAYS',
      value: trainingDays?.length ? `${trainingDays.length}/WK` : '—',
      says: 'Training days',
      answer: trainingDays?.length ? `${trainingDays.length} a week` : undefined,
    },
    {
      key: 'equipment',
      asks: ['equipment'],
      opens: 'equipment',
      label: 'GEAR',
      value: gearCellValue(equipmentPreset),
      says: 'Equipment',
      answer: EQUIPMENT_CHOICES.find(({ value }) => value === equipmentPreset)?.label,
    },
    {
      key: 'about',
      asks: ['about'],
      opens: 'about',
      label: 'AGE',
      value: ageGroup ?? '—',
      says: 'Age',
      answer: ageGroup?.replace('-', ' to '),
    },
  ]
  const said = ({ says, answer }: Cell) => `${says}, ${answer ?? 'not answered'}`

  const cellView = (cell: Cell, width: `${number}%`) => {
    const active = cell.asks.includes(step)
    const done = cell.answer !== undefined
    const words = (
      <>
        <Text
          fontFamily="$display"
          fontWeight="700"
          text="left"
          {...labelType}
          maxFontSizeMultiplier={SCOREBUG_FONT_CAP}
          letterSpacing={0.5}
          color={active ? roles.marker : roles.words}
          opacity={active ? 1 : MUTED_OPACITY}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {cell.label}
        </Text>
        <Text
          testID={`${testID}-val-${cell.key}`}
          fontFamily="$display"
          fontWeight="700"
          text="left"
          {...valueType}
          maxFontSizeMultiplier={SCOREBUG_FONT_CAP}
          letterSpacing={0.3}
          color={roles.words}
          opacity={done ? 1 : MUTED_OPACITY}
          style={TABULAR_NUMS}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {cell.value}
        </Text>
        {active ? (
          <YStack aria-hidden position="absolute" l={0} r={0} b={0} height={3} bg={roles.marker} />
        ) : null}
      </>
    )
    const shape = {
      // A set width, not a flex share: Yoga and the browser grow a flex item differently.
      width,
      borderLeftWidth: 1,
      borderColor: String(borderColor),
      paddingLeft: 6,
      paddingRight: 3,
      justifyContent: 'center',
      overflow: 'hidden',
      outlineOffset: RING_INSET,
    } as const
    return onOpenQuestion && done && !active ? (
      <ChoicePressable
        key={cell.key}
        testID={`${testID}-cell-${cell.key}`}
        role="button"
        accessibilityRole="button"
        accessibilityLabel={`${said(cell)}. Edit`}
        onPress={() => onOpenQuestion(cell.opens)}
        style={shape}
      >
        {words}
      </ChoicePressable>
    ) : (
      // The tile's summary already says it.
      <View
        key={cell.key}
        testID={`${testID}-cell-${cell.key}`}
        style={shape}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        {words}
      </View>
    )
  }

  const rowOf = (row: Cell[]) => {
    const all = row.reduce((sum, { key }) => sum + SCOREBUG_SHARE[key], 0)
    return row.map((cell) => cellView(cell, `${(SCOREBUG_SHARE[cell.key] / all) * 100}%`))
  }

  const chevron = CHEVRON * scorebugScale(fontScale)

  return (
    <XStack
      testID={testID}
      width="100%"
      minH={height}
      height={height}
      rounded={8}
      overflow="hidden"
      bg={roles.instrumentBackground}
      borderWidth={1}
      borderColor={borderColor}
    >
      <ChoicePressable
        testID="first-run-back"
        role="button"
        accessibilityRole="button"
        // The way back, then the bar in words. The cells beside it are buttons of their own.
        accessibilityLabel={`Back. Step ${count.step} of ${count.total}. ${cells.map(said).join('. ')}.`}
        onPress={onBack}
        style={{
          width: scorebugTile(fontScale),
          flexShrink: 0,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: String(roles.marker),
          outlineOffset: RING_INSET,
        }}
      >
        <ChevronLeft
          size={chevron}
          strokeWidth={2.75}
          color={tileInk}
          ml={-chevron * 0.3}
          mr={-chevron * 0.14}
        />
        <Text
          testID={stepTestID}
          fontFamily="$display"
          fontWeight="700"
          {...valueType}
          maxFontSizeMultiplier={SCOREBUG_FONT_CAP}
          letterSpacing={0.4}
          color={tileInk}
          style={TABULAR_NUMS}
          numberOfLines={1}
        >
          {`${count.step}/${count.total}`}
        </Text>
      </ChoicePressable>

      {twoRows ? (
        <YStack flex={1} minW={0}>
          <XStack flex={1}>{rowOf(cells.slice(0, 2))}</XStack>
          <XStack testID={`${testID}-row-2`} flex={1} borderTopWidth={1} borderColor={borderColor}>
            {rowOf(cells.slice(2))}
          </XStack>
        </YStack>
      ) : (
        <XStack flex={1} minW={0}>
          {rowOf(cells)}
        </XStack>
      )}
    </XStack>
  )
}
