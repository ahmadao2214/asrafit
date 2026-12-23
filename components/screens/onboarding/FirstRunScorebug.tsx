import React from 'react'
import { useWindowDimensions, View } from 'react-native'
import { ChevronLeft } from '@tamagui/lucide-icons'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { contrastRatio } from '../../../lib/contrast'
import {
  gearCellValue,
  seasonCellLabel,
  seasonCellValue,
  shortSportName,
} from '../../../lib/firstRunScorebug'
import {
  EQUIPMENT_CHOICES,
  FIRST_RUN_QUESTION_STEP,
  FIRST_RUN_TOTAL_STEPS,
  type FirstRunQuestion,
  type FirstRunQuestionStep,
} from '../../../lib/firstRunScreens'
import {
  SCOREBUG_FONT_CAP,
  SCOREBUG_LABEL,
  SCOREBUG_VALUE,
  scorebugHeight,
  scorebugRows,
  scorebugScale,
  scorebugTile,
} from '../../../lib/firstRunStage'
import { boardSpecFor } from '../../../lib/sportBoards'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { EquipmentPreset } from '../../../lib/trainingEquipment'
import type { AgeGroup } from '../../../types'
import {
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  hexWithAlpha,
  useFontScale,
  useScaledType,
  useSystemRoles,
} from '../../system'
import { ChoicePressable } from './FirstRunChoice'

/** The least a finger needs. */
const TOUCH = 44
/** Back's chevron. The icon's own side bearings come off, so it sits beside the step. */
const CHEVRON = 20
const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] }

export interface FirstRunScorebugSummary {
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
  step: FirstRunQuestionStep
  /** Makes the step tile the way back. */
  onBack?: () => void
  testID?: string
  stepTestID?: string
}

interface Cell {
  key: FirstRunQuestion
  label: string
  value: string
  /** The question and its answer for a screen reader. No answer yet: undefined. */
  says: string
  answer: string | undefined
  /** Its share of the width the words leave. */
  spare: number
}

/**
 * Broadcast Scorebug header for the First Run (play-final.html).
 * One row at standard text; larger text makes it taller, and two rows where one is too narrow: [1/6] | SPORT | 1ST GAME | DAYS | GEAR | AGE.
 * Fills live as each answer is locked, with a 3px marker underline on the active step. An answered cell opens its question, and the step tile goes back.
 */
export function FirstRunScorebug({
  sport,
  scheme,
  step,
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
  const theme = sportTheme(slug, scheme)

  // Pick chalk vs ink on the marker tile by highest contrast ratio across all sports × 2 schemes.
  const tileInk = (
    contrastRatio(theme.marker.hex, theme.chalk.hex) >=
    contrastRatio(theme.marker.hex, theme.ink.hex)
      ? theme.chalk.hex
      : theme.ink.hex
  ) as ColorTokens

  const borderColor = hexWithAlpha(String(roles.words), DIVIDER_OPACITY)
  const referenceNow = now ?? new Date()

  const { name, firstEvent } = boardSpecFor(slug)
  const seasonValue = seasonCellValue(seasonStart, referenceNow)
  const cells: Cell[] = [
    // Each cell is as wide as its words; these share out what is left.
    {
      key: 'sport',
      label: 'SPORT',
      value: shortSportName(slug),
      says: 'Sport',
      answer: name,
      spare: 1.35,
    },
    {
      key: 'season',
      label: seasonCellLabel(slug),
      value: seasonValue,
      says: firstEvent,
      answer:
        seasonStart === null
          ? 'No set season'
          : seasonStart &&
            (/^\d/.test(seasonValue) ? 'in ' : '') +
              seasonValue.toLowerCase().replace('wk', 'week'),
      spare: 0.92,
    },
    {
      key: 'days',
      label: 'DAYS',
      value: trainingDays?.length ? `${trainingDays.length}/WK` : '—',
      says: 'Training days',
      answer: trainingDays?.length ? `${trainingDays.length} a week` : undefined,
      spare: 0.66,
    },
    {
      key: 'equipment',
      label: 'GEAR',
      value: gearCellValue(equipmentPreset),
      says: 'Equipment',
      answer: EQUIPMENT_CHOICES.find(({ value }) => value === equipmentPreset)?.label,
      spare: 0.68,
    },
    {
      key: 'about',
      label: 'AGE',
      value: ageGroup ?? '—',
      says: 'Age',
      answer: ageGroup?.replace('-', ' to '),
      spare: 0.72,
    },
  ]
  const said = ({ says, answer }: Cell) => `${says}, ${answer ?? 'not answered'}`

  const cellView = (cell: Cell) => {
    const active = FIRST_RUN_QUESTION_STEP[cell.key] === step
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
      flexGrow: cell.spare,
      flexShrink: 1,
      flexBasis: 'auto',
      minWidth: onOpenQuestion ? TOUCH : 0,
      borderLeftWidth: 1,
      borderColor: String(borderColor),
      paddingLeft: 6,
      paddingRight: 3,
      justifyContent: 'center',
      overflow: 'hidden',
    } as const
    return onOpenQuestion && done && !active ? (
      <ChoicePressable
        key={cell.key}
        testID={`${testID}-cell-${cell.key}`}
        role="button"
        accessibilityRole="button"
        accessibilityLabel={`${said(cell)}. Edit`}
        onPress={() => onOpenQuestion(cell.key)}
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

  // The bar in words. The cells beside it are buttons of their own.
  const summary = `Step ${step} of ${FIRST_RUN_TOTAL_STEPS}. ${cells.map(said).join('. ')}.`
  const chevron = CHEVRON * scorebugScale(fontScale)
  const tileShape = {
    width: scorebugTile(fontScale),
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: String(roles.marker),
  } as const
  const stepText = (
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
      {`${step}/${FIRST_RUN_TOTAL_STEPS}`}
    </Text>
  )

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
      {onBack ? (
        <ChoicePressable
          testID="first-run-back"
          role="button"
          accessibilityRole="button"
          accessibilityLabel={`Back. ${summary}`}
          onPress={onBack}
          style={tileShape}
        >
          <ChevronLeft
            size={chevron}
            strokeWidth={2.75}
            color={tileInk}
            ml={-chevron * 0.3}
            mr={-chevron * 0.14}
          />
          {stepText}
        </ChoicePressable>
      ) : (
        <View
          testID={`${testID}-tile`}
          accessible
          role="img"
          accessibilityLabel={summary}
          style={tileShape}
        >
          {stepText}
        </View>
      )}

      {twoRows ? (
        <YStack flex={1} minW={0}>
          <XStack flex={1}>{cells.slice(0, 2).map(cellView)}</XStack>
          <XStack testID={`${testID}-row-2`} flex={1} borderTopWidth={1} borderColor={borderColor}>
            {cells.slice(2).map(cellView)}
          </XStack>
        </YStack>
      ) : (
        cells.map(cellView)
      )}
    </XStack>
  )
}
