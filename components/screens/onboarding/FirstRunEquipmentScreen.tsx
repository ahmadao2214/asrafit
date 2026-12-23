import React, { useState } from 'react'
import { Image, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { EQUIPMENT_CHOICES, FIRST_RUN_QUESTION_STEP } from '../../../lib/firstRunScreens'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { STAGE_MAX_WIDTH, questionRoom, shareRoom } from '../../../lib/firstRunStage'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { HOME_GEAR, type EquipmentPreset } from '../../../lib/trainingEquipment'
import { ExerciseDemoFigure } from '../../exercise-figure/ExerciseDemoFigure'
import { GEAR_LABELS } from '../../TrainingEquipment'
import {
  ActionButton,
  Body,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  TextAction,
  hexWithAlpha,
  spaceActivates,
  systemRoles,
  type SystemColorRoles,
} from '../../system'
import { OPENS_SHEET, useRadioNavigation } from '../../system/useRadioNavigation'
import { GEAR_SHAPE, GearArt, RACK_SHAPE, RackArt } from './EquipmentArt'
import { ChoiceCheck, ChoicePressable } from './FirstRunChoice'
import { FirstRunShell, useHops } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import { useStageWindow } from './FirstRunStage'

/** The figure's own frames, for a device that can't draw it live. */
const PUSH_UP_STILL = {
  whiteboard: require('../../../assets/images/push-up-light.webp'),
  chalkboard: require('../../../assets/images/push-up-dark.webp'),
} as const

/** The gear sheet's heading, four rows of tiles and Save. */
const GEAR_SHEET_HEIGHT = 604

/** Three choices share the room, each with its drawing as large as it goes. */
const CARD = { min: 88, max: 148 } as const
const CARD_GAP = 8

export interface FirstRunEquipmentScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** The choice shown as picked. */
  preset: EquipmentPreset
  /** Gear saved under Some equipment. Kept while another choice is picked. */
  gear: readonly string[]
  /** False while the page is behind another, so the figure rests. */
  active?: boolean
  /** Bodyweight and Full gym: one tap. */
  onSelectPreset: (preset: Exclude<EquipmentPreset, 'home'>) => void
  /** Picks Some equipment with this gear. */
  onSaveGear: (gear: string[]) => void
  onContinue: () => void
  onBack?: () => void
  primaryLabel?: string
  testID?: string
}

/**
 * First Run step 4: what the athlete trains with. Bodyweight and Full gym are
 * one tap. Some equipment opens the gear list, then shows how much was picked,
 * so the page keeps its length and Continue its place.
 */
export function FirstRunEquipmentScreen({
  sport,
  scheme,
  scorebug,
  preset,
  gear,
  active = true,
  onSelectPreset,
  onSaveGear,
  onContinue,
  onBack,
  primaryLabel = 'Continue',
  testID = 'first-run-equipment-screen',
}: FirstRunEquipmentScreenProps) {
  const slug = resolveSportSlug(sport)
  const roles = systemRoles(slug, scheme)
  const { width, height, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [picking, setPicking] = useState(false)
  const art = {
    ink: String(roles.words),
    paper: String(roles.instrumentBackground),
    pen: String(roles.marker),
  }
  // As tall as the gear needs. Larger text gets the full height.
  const gearSnap =
    fontScale > 1
      ? 88
      : Math.min(88, Math.ceil(((GEAR_SHEET_HEIGHT + insets.bottom) / height) * 100))
  const room = questionRoom(useStageWindow(), insets)
  const cardHeight = shareRoom(room - CARD_GAP * 2, 3, CARD.min, CARD.max)
  const artHeight = cardHeight - 16
  const artWidth = Math.round((Math.min(width, STAGE_MAX_WIDTH) - 32) * 0.4)
  const [hops, hop] = useHops()

  const drawing: Record<EquipmentPreset, React.ReactNode> = {
    bodyweight: (
      <ExerciseDemoFigure
        slug="push_up"
        sport={slug}
        scheme={scheme}
        width={artWidth}
        maxHeight={artHeight}
        holdOpeningPose={preset !== 'bodyweight' || !active}
        hideCanvasFromAccessibility
        fallback={
          <Image
            source={PUSH_UP_STILL[scheme]}
            style={{ width: artWidth, height: artWidth / 2 }}
            resizeMode="contain"
            accessible={false}
            aria-hidden
          />
        }
      />
    ),
    gym: <RackArt {...art} width={Math.min(artWidth, artHeight * RACK_SHAPE)} />,
    home: <GearArt {...art} item="dumbbell" width={Math.min(artWidth, artHeight * GEAR_SHAPE)} />,
  }

  return (
    <>
      <FirstRunShell
        sport={slug}
        scheme={scheme}
        step={FIRST_RUN_QUESTION_STEP.equipment}
        scorebug={{ ...scorebug, equipmentPreset: preset }}
        title="What can you train with?"
        primaryLabel={primaryLabel}
        onPrimaryPress={onContinue}
        hops={hops}
        primaryDisabled={preset === 'home' && gear.length === 0}
        onBack={onBack}
        testID={testID}
      >
        <YStack
          role="radiogroup"
          accessibilityLabel="Training equipment"
          gap="$2"
          testID="first-run-equipment"
        >
          {EQUIPMENT_CHOICES.map((choice) => {
            const { value } = choice
            const selected = value === preset
            const counted = value === 'home' && selected && gear.length > 0
            const hint = counted ? `${gear.length} selected` : choice.hint
            return (
              <EquipmentChoice
                key={value}
                value={value}
                label={choice.label}
                hint={hint}
                counted={counted}
                selected={selected}
                onSelect={() => {
                  if (value === 'home') return setPicking(true)
                  if (value !== preset) hop()
                  onSelectPreset(value)
                }}
                roles={roles}
                artWidth={artWidth}
                height={cardHeight}
              >
                {drawing[value]}
              </EquipmentChoice>
            )
          })}
        </YStack>
      </FirstRunShell>

      <SystemSheet
        open={picking}
        onOpenChange={setPicking}
        sport={slug}
        scheme={scheme}
        title="What do you have?"
        snapPoints={[gearSnap]}
        headerAction={
          <TextAction
            label="Cancel"
            onPress={() => setPicking(false)}
            sport={slug}
            scheme={scheme}
            testID="first-run-gear-cancel"
          />
        }
        testID="first-run-gear"
      >
        <GearPicker
          sport={slug}
          scheme={scheme}
          roles={roles}
          saved={gear}
          onSave={(next) => {
            setPicking(false)
            if (preset !== 'home' || next.join() !== gear.join()) hop()
            onSaveGear(next)
          }}
        />
      </SystemSheet>
    </>
  )
}

/** One choice as a radio row: its drawing, its name and a check. */
function EquipmentChoice({
  value,
  label,
  hint,
  counted,
  selected,
  onSelect,
  roles,
  artWidth,
  height,
  children,
}: {
  value: EquipmentPreset
  label: string
  hint: string
  /** The hint counts saved gear, and the row edits it. */
  counted: boolean
  selected: boolean
  onSelect: () => void
  roles: SystemColorRoles
  artWidth: number
  height: number
  children: React.ReactNode
}) {
  const { rowRef, webProps } = useRadioNavigation(selected, onSelect)
  const muted = String(hexWithAlpha(roles.words, MUTED_OPACITY))
  const pen = String(roles.marker)
  return (
    <ChoicePressable
      ref={rowRef as never}
      testID={`first-run-equipment-${value}`}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${hint}${counted ? '. Edit' : ''}`}
      accessibilityHint={value === 'home' ? 'Opens your gear list' : undefined}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      onPress={onSelect}
      {...webProps}
      {...(value === 'home' ? OPENS_SHEET : null)}
      style={{
        minHeight: height,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: RADIUS_ROLES.container,
        borderWidth: selected ? 2 : 1,
        // The thicker border takes its extra pixel from the padding, so nothing shifts.
        paddingHorizontal: selected ? 11 : 12,
        paddingVertical: selected ? 5 : 6,
        borderColor: selected ? pen : muted,
        // The figure paints its own ground, and this is it.
        backgroundColor: String(roles.instrumentBackground),
      }}
    >
      <YStack
        width={artWidth}
        height={height - 16}
        items="center"
        justify="center"
        pointerEvents="none"
        aria-hidden
      >
        {children}
      </YStack>
      <YStack flex={1} pl="$3" pr="$2" pointerEvents="none">
        <Body fontWeight="600">{label}</Body>
        <XStack gap="$2" flexWrap="wrap">
          <Supporting numeric={counted}>{hint}</Supporting>
          {counted ? (
            <Supporting opacity={1} color="words" fontWeight="600" textDecorationLine="underline">
              Edit
            </Supporting>
          ) : null}
        </XStack>
      </YStack>
      <ChoiceCheck
        checked={selected}
        fill={pen}
        ink={roles.instrumentBackground as ColorTokens}
        border={muted}
      />
    </ChoicePressable>
  )
}

/** The gear list. Nothing is saved until Save, so Cancel leaves the plan alone. */
function GearPicker({
  sport,
  scheme,
  roles,
  saved,
  onSave,
}: {
  sport: Sport | string
  scheme: Scheme
  roles: SystemColorRoles
  saved: readonly string[]
  onSave: (gear: string[]) => void
}) {
  const [gear, setGear] = useState<readonly string[]>(saved)
  const { width, height, fontScale } = useWindowDimensions()
  const muted = String(hexWithAlpha(roles.words, MUTED_OPACITY))
  const pen = String(roles.marker)
  const art = { ink: String(roles.words), paper: String(roles.instrumentBackground), pen }
  const oneColumn = width / Math.max(1, fontScale) < 280
  // Short phones get shorter tiles, so Save shows without scrolling.
  const short = height < 700

  return (
    <YStack gap="$4" pt="$1">
      <XStack
        flexWrap="wrap"
        justify="space-between"
        rowGap="$2"
        role="group"
        accessibilityLabel="Your gear"
      >
        {HOME_GEAR.map((item) => {
          const checked = gear.includes(item)
          const toggle = () =>
            setGear((was) =>
              was.includes(item) ? was.filter((entry) => entry !== item) : [...was, item]
            )
          return (
            <ChoicePressable
              key={item}
              testID={`first-run-equipment-gear-${item}`}
              role="checkbox"
              accessibilityRole="checkbox"
              accessibilityLabel={GEAR_LABELS[item]}
              accessibilityState={{ checked }}
              aria-checked={checked}
              onPress={toggle}
              {...spaceActivates(toggle)}
              style={{
                width: oneColumn ? '100%' : '48.5%',
                minHeight: short ? 84 : 96,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                borderRadius: RADIUS_ROLES.container,
                borderWidth: checked ? 2 : 1,
                padding: (short ? 4 : 8) - (checked ? 1 : 0),
                borderColor: checked ? pen : muted,
                backgroundColor: checked ? String(hexWithAlpha(roles.marker, 0.08)) : 'transparent',
              }}
            >
              <YStack pointerEvents="none" aria-hidden>
                <GearArt {...art} item={item} width={short ? 68 : 84} />
              </YStack>
              <Supporting opacity={1} color="words" fontWeight="600" text="center">
                {GEAR_LABELS[item]}
              </Supporting>
              <YStack position="absolute" t={8} r={8}>
                <ChoiceCheck
                  shape="square"
                  checked={checked}
                  fill={pen}
                  ink={roles.instrumentBackground as ColorTokens}
                  border={muted}
                  size={20}
                />
              </YStack>
            </ChoicePressable>
          )
        })}
      </XStack>
      <ActionButton
        label={gear.length > 0 ? `Save gear (${gear.length})` : 'Select at least one item'}
        disabled={gear.length === 0}
        onPress={() => onSave(HOME_GEAR.filter((item) => gear.includes(item)))}
        sport={sport}
        scheme={scheme}
        testID="first-run-gear-save"
      />
    </YStack>
  )
}
