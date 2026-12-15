import React, { useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { XStack, YStack } from 'tamagui'
import { expect, userEvent, within } from 'storybook/test'
import { resolveSportSlug, sportTheme, type Scheme } from '../../lib/sportTokens'
import {
  DIVIDER_OPACITY,
  hexWithAlpha,
  SystemThemeProvider,
  useSystemRoles,
} from '../../components/system/tokens'
import {
  Body,
  Caption,
  Display,
  Overline,
  SectionTitle,
  Supporting,
  Title,
} from '../../components/system/Typography'
import { ActionButton, TextAction } from '../../components/system/Button'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

function hexToRgbString(hex: string): string {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  return `rgb(${r}, ${g}, ${b})`
}

function assertNoForbiddenCopy(root: HTMLElement) {
  const text = root.textContent ?? ''
  expect(text).not.toMatch(/\b1[23]\s+weeks\b/i)
  expect(text).not.toMatch(/\$\s*35\b/)
  expect(text).not.toMatch(/\b(?:GPP|SPP|SSP)\b/)
}

function TypeScaleShowcaseInner() {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const dividerColor = hexWithAlpha(roles.words, DIVIDER_OPACITY)

  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      px="$4"
      pt={insets.top + 16}
      pb={insets.bottom + 16}
      gap="$4"
    >
      <YStack gap="$1">
        <Overline testID="type-overline">Type Scale · Two Faces</Overline>
        <Display testID="type-display">Lower Body Foundation</Display>
        <Supporting testID="type-intro">
          Barlow Condensed headlines paired with Plus Jakarta Sans UI type.
        </Supporting>
      </YStack>

      <YStack height={1} bg={dividerColor} />

      <YStack gap="$3">
        <YStack gap="$0.5">
          <Overline>Title · 24 / 30 Bold</Overline>
          <Title testID="type-title">Jordan Reyes</Title>
        </YStack>

        <YStack gap="$0.5">
          <Overline>Section · 18 / 24 SemiBold</Overline>
          <SectionTitle testID="type-section">Today’s Lifts</SectionTitle>
        </YStack>

        <YStack gap="$0.5">
          <Overline>Body · 16 / 24 Regular</Overline>
          <Body testID="type-body">Back squat · 4 sets × 6 reps</Body>
        </YStack>

        <YStack gap="$0.5">
          <Overline>Supporting · 14 / 20 · 72% words</Overline>
          <Supporting testID="type-supporting">Rest 2 minutes between working sets</Supporting>
        </YStack>

        <YStack gap="$0.5">
          <Overline>Caption · 12 / 16 · 72% words</Overline>
          <Caption testID="type-caption">Never below 12pt across any screen</Caption>
        </YStack>
      </YStack>

      <YStack height={1} bg={dividerColor} />

      <YStack gap="$2">
        <Overline>Tabular Figures (numeric)</Overline>
        <XStack items="baseline" gap="$3">
          <Display testID="type-numeric-week" color="marker" numeric>
            04
          </Display>
          <Supporting>Week number · marker pen · Barlow Condensed</Supporting>
        </XStack>
        <YStack gap="$1">
          <XStack justify="space-between" items="center">
            <Supporting>Set 1</Supporting>
            <Body testID="type-numeric-row-1" numeric fontWeight="600">
              111 lb × 11 reps
            </Body>
          </XStack>
          <XStack justify="space-between" items="center">
            <Supporting>Set 2</Supporting>
            <Body testID="type-numeric-row-2" numeric fontWeight="600">
              225 lb × 08 reps
            </Body>
          </XStack>
          <XStack justify="space-between" items="center">
            <Supporting>Set 3</Supporting>
            <Body testID="type-numeric-row-3" numeric fontWeight="600">
              315 lb × 05 reps
            </Body>
          </XStack>
        </YStack>
      </YStack>
    </YStack>
  )
}

function TypeScaleShowcase() {
  const { sport, scheme } = useFrame()
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <TypeScaleShowcaseInner />
    </SystemThemeProvider>
  )
}

function ButtonsShowcaseInner() {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const dividerColor = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const [loggedSets, setLoggedSets] = useState(0)
  const [skippedCount, setSkippedCount] = useState(0)

  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      px="$4"
      pt={insets.top + 16}
      pb={insets.bottom + 16}
      gap="$4"
    >
      <YStack gap="$1">
        <Overline>Actions · Neutral Primary</Overline>
        <Display testID="buttons-heading">Execute</Display>
        <Supporting>
          One filled neutral button per screen. Secondary actions stay plain text in the words
          colour.
        </Supporting>
      </YStack>

      <YStack gap="$2">
        <XStack justify="space-between" items="center">
          <Supporting>Sets logged</Supporting>
          <Body testID="logged-count" numeric fontWeight="700">
            {loggedSets}
          </Body>
        </XStack>
        <XStack justify="space-between" items="center">
          <Supporting>Exercises skipped</Supporting>
          <Body testID="skipped-count" numeric fontWeight="700">
            {skippedCount}
          </Body>
        </XStack>
      </YStack>

      <YStack gap="$2">
        <ActionButton
          testID="action-primary"
          label="Log Set"
          onPress={() => setLoggedSets((n) => n + 1)}
        />
        <TextAction
          testID="action-secondary"
          label="Skip exercise"
          onPress={() => setSkippedCount((n) => n + 1)}
        />
      </YStack>

      <YStack height={1} bg={dividerColor} />

      <YStack gap="$3">
        <SectionTitle>Button States</SectionTitle>

        <YStack gap="$1">
          <Overline>Loading</Overline>
          <ActionButton
            testID="action-loading"
            label="Saving set"
            loading
            onPress={() => setLoggedSets((n) => n + 1)}
          />
        </YStack>

        <YStack gap="$1">
          <Overline>Disabled</Overline>
          <ActionButton
            testID="action-disabled"
            label="Complete workout"
            disabled
            onPress={() => setLoggedSets((n) => n + 1)}
          />
          <TextAction
            testID="text-action-disabled"
            label="Reset session"
            disabled
            onPress={() => setSkippedCount((n) => n + 1)}
          />
        </YStack>
      </YStack>
    </YStack>
  )
}

function ButtonsShowcase() {
  const { sport, scheme } = useFrame()
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ButtonsShowcaseInner />
    </SystemThemeProvider>
  )
}

const meta = {
  title: 'Primitives/Typography & Buttons',
  component: TypeScaleShowcase,
  parameters: figmaDesign('0:1'),
} satisfies Meta<typeof TypeScaleShowcase>

export default meta

export const TypeScaleAndRoles: StoryObj<typeof meta> = {
  name: 'Type Scale & Roles',
  parameters: figmaDesign('0:1'),
  render: () => <TypeScaleShowcase />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const displayEl = canvas.getByTestId('type-display')
    const titleEl = canvas.getByTestId('type-title')
    const sectionEl = canvas.getByTestId('type-section')
    const bodyEl = canvas.getByTestId('type-body')
    const supportingEl = canvas.getByTestId('type-supporting')
    const captionEl = canvas.getByTestId('type-caption')
    const overlineEl = canvas.getByTestId('type-overline')
    const weekEl = canvas.getByTestId('type-numeric-week')

    await expect(displayEl).toBeVisible()
    await expect(titleEl).toBeVisible()
    await expect(sectionEl).toBeVisible()
    await expect(bodyEl).toBeVisible()
    await expect(supportingEl).toBeVisible()
    await expect(captionEl).toBeVisible()
    await expect(overlineEl).toBeVisible()
    await expect(weekEl).toBeVisible()

    const displayStyle = window.getComputedStyle(displayEl)
    expect(displayStyle.fontFamily).toContain('BarlowCondensed')
    expect(displayStyle.fontFamily).not.toContain('BebasNeue')
    expect(displayStyle.fontSize).toBe('28px')

    const captionStyle = window.getComputedStyle(captionEl)
    expect(Number.parseFloat(captionStyle.fontSize)).toBeGreaterThanOrEqual(12)
    expect(Number.parseFloat(captionStyle.opacity)).toBeCloseTo(0.72, 2)

    const supportingStyle = window.getComputedStyle(supportingEl)
    expect(Number.parseFloat(supportingStyle.opacity)).toBeCloseTo(0.72, 2)
  },
}

export const ButtonsAndActions: StoryObj<typeof meta> = {
  name: 'Buttons & Actions',
  parameters: figmaDesign('59:2954'),
  render: () => <ButtonsShowcase />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    const primaryBtn = canvas.getByTestId('action-primary')
    const secondaryBtn = canvas.getByTestId('action-secondary')
    const loadingBtn = canvas.getByTestId('action-loading')
    const disabledBtn = canvas.getByTestId('action-disabled')
    const loggedCount = canvas.getByTestId('logged-count')
    const skippedCount = canvas.getByTestId('skipped-count')

    await expect(primaryBtn).toBeVisible()
    await expect(secondaryBtn).toBeVisible()

    const primaryBg = window.getComputedStyle(primaryBtn).backgroundColor
    expect(primaryBg).toBe(hexToRgbString(theme.button.hex))
    expect(primaryBg).not.toBe(hexToRgbString(theme.marker.hex))
    // Never Electric Blue (37, 99, 235)
    expect(primaryBg).not.toBe('rgb(37, 99, 235)')
    expect(primaryBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(48)

    const secondaryBg = window.getComputedStyle(secondaryBtn).backgroundColor
    expect(secondaryBg).toBe('rgba(0, 0, 0, 0)')
    expect(secondaryBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)

    await expect(loadingBtn).toHaveAttribute('aria-disabled', 'true')
    await expect(disabledBtn).toHaveAttribute('aria-disabled', 'true')

    await expect(loggedCount).toHaveTextContent('0')
    await expect(skippedCount).toHaveTextContent('0')

    await userEvent.click(primaryBtn)
    await expect(loggedCount).toHaveTextContent('1')

    await userEvent.click(secondaryBtn)
    await expect(skippedCount).toHaveTextContent('1')
  },
}
