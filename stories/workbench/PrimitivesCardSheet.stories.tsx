import React, { useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { Button, Input, ScrollView, Text, YStack, type ColorTokens } from 'tamagui'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import {
  ChoiceRow,
  Divider,
  FactRow,
  SurfaceCard,
  hexWithAlpha,
} from '../../components/system/Card'
import { SystemSheet } from '../../components/system/SystemSheet'
import { MUTED_ALPHA, resolveSportSlug, sportTheme } from '../../lib/sportTokens'
import { RADIUS_ROLES } from '../../lib/spaceScale'
import { TYPE_SCALE } from '../../lib/typeScale'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

const DAY_OPTIONS = [
  { id: '3-days', label: '3 days', supporting: 'Two lower, one upper push/pull' },
  { id: '4-days', label: '4 days', supporting: 'Upper/lower split with speed work' },
  { id: '5-days', label: '5 days', supporting: 'High-frequency strength and power' },
] as const

function CardsAndChoicesDemo() {
  const { sport, scheme, palette } = useFrame()
  const insets = useSafeAreaInsets()
  const [selectedDays, setSelectedDays] = useState<string>('3-days')
  const [choiceActivations, setChoiceActivations] = useState(0)

  const wordsColor = palette.text as ColorTokens
  const mutedColor = hexWithAlpha(palette.text, MUTED_ALPHA)

  return (
    <ScrollView flex={1} bg={palette.background} showsVerticalScrollIndicator={false}>
      <YStack pt={insets.top + 16} pb={insets.bottom + 16} px="$4" gap="$5">
        <YStack gap="$1">
          <Text
            accessibilityRole="header"
            fontFamily="$body"
            fontSize={TYPE_SCALE.section.size}
            lineHeight={TYPE_SCALE.section.lineHeight}
            fontWeight="600"
            color={wordsColor}
          >
            Core lift numbers
          </Text>
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.supporting.size}
            lineHeight={TYPE_SCALE.supporting.lineHeight}
            color={mutedColor}
          >
            SurfaceCard with FactRow and 1px hairlines
          </Text>
        </YStack>

        <SurfaceCard sport={sport} scheme={scheme} testID="lifts-card">
          <FactRow
            sport={sport}
            scheme={scheme}
            label="Back squat"
            value="225 lb"
            supporting="Estimated 1RM"
            numericValue
            testID="fact-squat"
          />
          <Divider sport={sport} scheme={scheme} />
          <FactRow
            sport={sport}
            scheme={scheme}
            label="Bench press"
            value="155 lb"
            numericValue
            testID="fact-bench"
          />
          <Divider sport={sport} scheme={scheme} />
          <FactRow
            sport={sport}
            scheme={scheme}
            label="Trap bar deadlift"
            value="295 lb"
            numericValue
            testID="fact-deadlift"
          />
        </SurfaceCard>

        <YStack gap="$3">
          <Text
            accessibilityRole="header"
            fontFamily="$body"
            fontSize={TYPE_SCALE.section.size}
            lineHeight={TYPE_SCALE.section.lineHeight}
            fontWeight="600"
            color={wordsColor}
          >
            Training days per week
          </Text>
          <YStack gap="$2.5" role="radiogroup" accessibilityLabel="Training days per week">
            {DAY_OPTIONS.map((option) => (
              <ChoiceRow
                key={option.id}
                sport={sport}
                scheme={scheme}
                label={option.label}
                supporting={option.supporting}
                selected={selectedDays === option.id}
                onPress={() => {
                  setSelectedDays(option.id)
                  setChoiceActivations((n) => n + 1)
                }}
                testID={`choice-${option.id}`}
              />
            ))}
          </YStack>
          <Text
            testID="choice-activation-count"
            fontFamily="$body"
            fontSize={TYPE_SCALE.caption.size}
            lineHeight={TYPE_SCALE.caption.lineHeight}
            color={mutedColor}
          >
            {`Selections: ${choiceActivations}`}
          </Text>
        </YStack>
      </YStack>
    </ScrollView>
  )
}

function SheetDemo({ initialOpen = false }: { initialOpen?: boolean }) {
  const { sport, scheme, palette } = useFrame()
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState(initialOpen)
  const [load, setLoad] = useState('135')

  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const wordsColor = palette.text as ColorTokens
  const mutedColor = hexWithAlpha(palette.text, MUTED_ALPHA)
  const buttonFace = theme.button.hex as ColorTokens
  const buttonLabel = (scheme === 'chalkboard' ? theme.ink.hex : theme.chalk.hex) as ColorTokens

  return (
    <YStack
      flex={1}
      bg={palette.background}
      pt={insets.top + 16}
      pb={insets.bottom + 16}
      px="$4"
      justify="center"
      gap="$4"
    >
      <SurfaceCard sport={sport} scheme={scheme}>
        <FactRow sport={sport} scheme={scheme} label="Back squat" value="Set 2 of 4" numericValue />
        <Divider sport={sport} scheme={scheme} />
        <FactRow
          sport={sport}
          scheme={scheme}
          label="Current load"
          value={`${load || '0'} lb`}
          numericValue
        />
      </SurfaceCard>

      <Button
        testID="open-system-sheet"
        height={48}
        rounded={14}
        bg={buttonFace}
        color={buttonLabel}
        fontFamily="$body"
        fontSize={TYPE_SCALE.body.size}
        fontWeight="700"
        borderWidth={0}
        pressStyle={{ bg: buttonFace, opacity: 0.85 }}
        onPress={() => setOpen(true)}
      >
        Edit set
      </Button>

      <SystemSheet
        open={open}
        onOpenChange={setOpen}
        sport={sport}
        scheme={scheme}
        title="Edit set"
        testID="primitive-sheet"
        headerAction={
          <Button
            testID="close-system-sheet"
            chromeless
            bg="transparent"
            color={wordsColor}
            minH={44}
            minW={44}
            px="$2"
            fontFamily="$body"
            fontSize={TYPE_SCALE.body.size}
            fontWeight="600"
            pressStyle={{ bg: 'transparent', opacity: 0.72 }}
            onPress={() => setOpen(false)}
          >
            Close
          </Button>
        }
      >
        <SurfaceCard sport={sport} scheme={scheme} padded={false}>
          <YStack px="$4">
            <FactRow
              sport={sport}
              scheme={scheme}
              label="Prescribed"
              value="6 reps"
              numericValue
              testID="sheet-fact-row"
            />
          </YStack>
        </SurfaceCard>

        <YStack gap="$2">
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.supporting.size}
            lineHeight={TYPE_SCALE.supporting.lineHeight}
            fontWeight="500"
            color={mutedColor}
          >
            Load (lb)
          </Text>
          <Input
            testID="sheet-load-input"
            minH={48}
            px="$3"
            rounded={RADIUS_ROLES.control}
            borderWidth={1}
            borderColor={mutedColor}
            bg={palette.background}
            color={wordsColor}
            placeholderTextColor={mutedColor}
            placeholder="135"
            keyboardType="numeric"
            fontFamily="$body"
            fontSize={TYPE_SCALE.body.size}
            value={load}
            onChangeText={setLoad}
            accessibilityLabel="Load in pounds"
          />
        </YStack>

        <Button
          testID="save-system-sheet"
          height={48}
          rounded={14}
          bg={buttonFace}
          color={buttonLabel}
          fontFamily="$body"
          fontSize={TYPE_SCALE.body.size}
          fontWeight="700"
          borderWidth={0}
          pressStyle={{ bg: buttonFace, opacity: 0.85 }}
          onPress={() => setOpen(false)}
        >
          Save set
        </Button>
      </SystemSheet>
    </YStack>
  )
}

const meta = {
  title: 'Primitives/Cards, Choices & Sheet',
  component: CardsAndChoicesDemo,
  parameters: figmaDesign('59:2954'),
} satisfies Meta<typeof CardsAndChoicesDemo>

export default meta

export const CardsAndChoices: StoryObj<typeof meta> = {
  render: () => <CardsAndChoicesDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const option3 = canvas.getByTestId('choice-3-days')
    const option4 = canvas.getByTestId('choice-4-days')
    const option5 = canvas.getByTestId('choice-5-days')
    const count = canvas.getByTestId('choice-activation-count')

    await expect(option3).toHaveAttribute('aria-checked', 'true')
    await expect(option4).toHaveAttribute('aria-checked', 'false')
    await expect(count).toHaveTextContent('Selections: 0')

    // Click selection + roving tabIndex check (only checked radio is a Tab stop).
    await userEvent.click(option4)
    await waitFor(() => expect(option4).toHaveAttribute('aria-checked', 'true'))
    await expect(count).toHaveTextContent('Selections: 1')
    await expect(option3).toHaveAttribute('aria-checked', 'false')
    await expect(option4).toHaveAttribute('tabindex', '0')
    await expect(option3).toHaveAttribute('tabindex', '-1')
    await expect(option5).toHaveAttribute('tabindex', '-1')

    // Keyboard arrow navigation inside radiogroup: ArrowRight selects 5 days, ArrowLeft returns to 4 days.
    option4.focus()
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(option5).toHaveAttribute('aria-checked', 'true'))
    await expect(option5).toHaveFocus()
    await expect(count).toHaveTextContent('Selections: 2')
    await userEvent.keyboard('{ArrowLeft}')
    await waitFor(() => expect(option4).toHaveAttribute('aria-checked', 'true'))
    await expect(option4).toHaveFocus()
    await expect(count).toHaveTextContent('Selections: 3')

    // Single Enter and single Space each fire onPress exactly once (no double-fire).
    await userEvent.keyboard('{Enter}')
    await expect(count).toHaveTextContent('Selections: 4')
    await userEvent.keyboard(' ')
    await expect(count).toHaveTextContent('Selections: 5')
  },
}

export const SheetInteractive: StoryObj<typeof meta> = {
  render: () => <SheetDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const opener = canvas.getByTestId('open-system-sheet')
    await userEvent.click(opener)

    // Tamagui Sheet portals out of the story root.
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(page.getByTestId('sheet-fact-row')).toBeVisible(), { timeout: 3000 })
    const dialog = page.getByRole('dialog', { name: 'Edit set' })
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('primitive-sheet-title')).toHaveTextContent('Edit set')
    await expect(page.getByText('6 reps')).toBeVisible()

    // Focus moves inside dialog on open and stays contained across Tab; Escape dismisses and restores focus.
    await waitFor(() =>
      expect(dialog.contains(canvasElement.ownerDocument.activeElement)).toBe(true)
    )
    await userEvent.keyboard('{Tab}')
    await expect(dialog.contains(canvasElement.ownerDocument.activeElement)).toBe(true)

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByTestId('sheet-fact-row')).toBeNull(), { timeout: 3000 })
    await waitFor(() => expect(opener).toHaveFocus())
  },
}

export const SheetOpen: StoryObj<typeof meta> = {
  render: () => <SheetDemo initialOpen />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(page.getByTestId('sheet-fact-row')).toBeVisible(), { timeout: 3000 })
    const dialog = page.getByRole('dialog', { name: 'Edit set' })
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('primitive-sheet-title')).toHaveTextContent('Edit set')
    await waitFor(() =>
      expect(dialog.contains(canvasElement.ownerDocument.activeElement)).toBe(true)
    )
    await userEvent.keyboard('{Tab}')
    await expect(dialog.contains(canvasElement.ownerDocument.activeElement)).toBe(true)
  },
}
