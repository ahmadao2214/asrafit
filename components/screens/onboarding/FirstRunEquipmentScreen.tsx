import React from 'react'
import { Platform, Pressable, useWindowDimensions } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { EQUIPMENT_CHOICES, FIRST_RUN_QUESTION_STEP } from '../../../lib/firstRunScreens'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { HOME_GEAR, type EquipmentPreset } from '../../../lib/trainingEquipment'
import { GEAR_LABELS } from '../../TrainingEquipment'
import {
  Body,
  MUTED_OPACITY,
  Supporting,
  hexWithAlpha,
  spaceActivates,
  systemRoles,
} from '../../system'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

/** Shown while Some equipment has nothing ticked. */
export const EQUIPMENT_GEAR_NEEDED = 'Choose your gear or select Bodyweight.'

/** Three columns from this width; a phone stacks the choices as rows. */
const WIDE_LAYOUT = 600
const MIN_TOUCH = 44

/** One line drawing per choice: a rack and bar, a home bench, an athlete in a lunge. */
const DRAWINGS: Record<EquipmentPreset, React.ReactNode> = {
  gym: (
    <Path d="M10 73h90M24 72V14h62v58M40 14v58M70 14v58M9 37h92M16 29v16m5-19v22m68-22v22m5-19v16M46 55h18m-14 1v16m11-16v16M28 20h8m38 0h8" />
  ),
  home: (
    <Path d="M9 38 55 8l46 30M18 32v39h74V32M40 50h30m-34-9v18m5-23v28m28-28v28m5-23v18M30 45v10m50-10v10" />
  ),
  bodyweight: (
    <>
      <Circle cx={73} cy={16} r={7} />
      <Path d="m66 26-15 8-14 1m29-9 12 15 15-3M66 26 49 47l23 5 8 18h10M49 47 34 64l-15 6-3-5M10 74h90" />
    </>
  ),
}

function Drawing({
  preset,
  color,
  width,
  height,
}: {
  preset: EquipmentPreset
  color: string
  width: number | `${number}%`
  height: number
}) {
  return (
    // Decorative: the choice's label and hint say everything the drawing does.
    <Svg
      width={width}
      height={height}
      viewBox="0 0 110 86"
      fill="none"
      stroke={color}
      strokeWidth={2.7}
      strokeLinejoin="round"
      strokeLinecap="round"
      accessible={false}
      aria-hidden
    >
      {DRAWINGS[preset]}
    </Svg>
  )
}

export interface FirstRunEquipmentScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** The choice shown as picked. */
  preset: EquipmentPreset
  /** Gear ticked under Some equipment. Kept while another choice is picked. */
  gear: readonly string[]
  onSelectPreset: (preset: EquipmentPreset) => void
  onToggleGear: (item: string) => void
  onContinue: () => void
  onBack?: () => void
  testID?: string
}

/**
 * First Run step 4: what the athlete trains with. Full gym, Some equipment or
 * Bodyweight, each with a drawing. Some equipment lists the gear to tick, and
 * Continue waits for at least one. The usual setup can change for any workout.
 */
export function FirstRunEquipmentScreen({
  sport,
  scheme,
  scorebug,
  preset,
  gear,
  onSelectPreset,
  onToggleGear,
  onContinue,
  onBack,
  testID = 'first-run-equipment-screen',
}: FirstRunEquipmentScreenProps) {
  const slug = resolveSportSlug(sport)
  const roles = systemRoles(slug, scheme)
  const { width, fontScale } = useWindowDimensions()
  const available = width / Math.max(1, fontScale)
  const gearWidth = available >= 720 ? '24%' : available >= 340 ? '49%' : '100%'
  const wide = width >= WIDE_LAYOUT
  const marker = String(roles.marker)
  const words = String(roles.words)
  const muted = hexWithAlpha(roles.words, MUTED_OPACITY)
  const needsGear = preset === 'home' && gear.length === 0
  const pointer = Platform.OS === 'web' ? ('pointer' as const) : ('auto' as const)

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={FIRST_RUN_QUESTION_STEP.equipment}
      scorebug={{ ...scorebug, equipmentPreset: preset }}
      // The drawings are this step's art; the play waits for the reveal.
      hideBoard
      boardVariant="stage3"
      title="What can you train with?"
      supporting="Pick your usual setup. You can change it for any workout."
      primaryLabel="Continue"
      onPrimaryPress={onContinue}
      primaryDisabled={needsGear}
      onBack={onBack}
      testID={testID}
    >
      <YStack
        role="radiogroup"
        accessibilityLabel="Training equipment"
        flexDirection={wide ? 'row' : 'column'}
        gap="$2"
        testID="first-run-equipment"
      >
        {EQUIPMENT_CHOICES.map((choice) => {
          const selected = choice.value === preset
          const select = () => onSelectPreset(choice.value)
          return (
            <Pressable
              key={choice.value}
              testID={`first-run-equipment-${choice.value}`}
              accessibilityRole="radio"
              accessibilityLabel={`${choice.label}. ${choice.hint}`}
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              onPress={select}
              {...spaceActivates(select)}
              style={({ pressed }) => ({
                flex: wide ? 1 : undefined,
                minHeight: MIN_TOUCH,
                borderRadius: RADIUS_ROLES.container,
                borderWidth: selected ? 2 : 1,
                // The thicker selected border takes its extra pixel from the padding, so nothing shifts.
                padding: selected ? 11 : 12,
                borderColor: selected ? marker : String(muted),
                backgroundColor: selected
                  ? String(hexWithAlpha(roles.marker, 0.08))
                  : 'transparent',
                opacity: pressed ? 0.78 : 1,
                cursor: pointer,
              })}
            >
              <YStack
                flexDirection={wide ? 'column' : 'row'}
                items={wide ? 'flex-start' : 'center'}
                gap={wide ? '$2' : '$3'}
                pointerEvents="none"
              >
                <Drawing
                  preset={choice.value}
                  color={selected ? marker : words}
                  width={wide ? '100%' : 64}
                  height={wide ? 90 : 52}
                />
                <YStack flex={wide ? undefined : 1} gap="$0.5" pr={wide ? 0 : '$5'}>
                  <Body fontWeight="600" text="left">
                    {choice.label}
                  </Body>
                  <Supporting text="left">{choice.hint}</Supporting>
                </YStack>
              </YStack>
              <YStack
                position="absolute"
                t={10}
                r={10}
                width={20}
                height={20}
                rounded={10}
                borderWidth={selected ? 0 : 1}
                borderColor={muted}
                bg={selected ? roles.marker : 'transparent'}
                items="center"
                justify="center"
                pointerEvents="none"
                aria-hidden
              >
                {selected ? <Check size={14} color={roles.boardSurface} /> : null}
              </YStack>
            </Pressable>
          )
        })}
      </YStack>

      {preset === 'home' ? (
        <YStack gap="$2" testID="first-run-equipment-gear">
          <Body fontWeight="600">Which gear do you have?</Body>
          <XStack
            flexWrap="wrap"
            justify="space-between"
            rowGap="$2"
            role="group"
            accessibilityLabel="Your gear"
          >
            {HOME_GEAR.map((item) => {
              const checked = gear.includes(item)
              const toggle = () => onToggleGear(item)
              return (
                <Pressable
                  key={item}
                  testID={`first-run-equipment-gear-${item}`}
                  accessibilityRole="checkbox"
                  accessibilityLabel={GEAR_LABELS[item]}
                  accessibilityState={{ checked }}
                  aria-checked={checked}
                  onPress={toggle}
                  {...spaceActivates(toggle)}
                  style={({ pressed }) => ({
                    width: gearWidth,
                    minHeight: MIN_TOUCH,
                    justifyContent: 'center',
                    borderRadius: RADIUS_ROLES.control,
                    borderWidth: checked ? 2 : 1,
                    paddingHorizontal: checked ? 9 : 10,
                    paddingVertical: checked ? 5 : 6,
                    borderColor: checked ? marker : String(muted),
                    backgroundColor: checked
                      ? String(hexWithAlpha(roles.marker, 0.08))
                      : 'transparent',
                    opacity: pressed ? 0.78 : 1,
                    cursor: pointer,
                  })}
                >
                  <XStack items="center" gap="$1.5" pointerEvents="none">
                    <YStack width={16}>
                      {checked ? <Check size={16} color={roles.marker} /> : null}
                    </YStack>
                    <Body flex={1} color={checked ? 'marker' : 'words'}>
                      {GEAR_LABELS[item]}
                    </Body>
                  </XStack>
                </Pressable>
              )
            })}
          </XStack>
          {needsGear ? (
            <Supporting
              testID="first-run-equipment-feedback"
              opacity={1}
              color="words"
              role="status"
              accessibilityLiveRegion="polite"
            >
              {EQUIPMENT_GEAR_NEEDED}
            </Supporting>
          ) : null}
        </YStack>
      ) : null}
    </FirstRunShell>
  )
}
