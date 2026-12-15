import React, { useState } from 'react'
import { ScrollView } from 'react-native'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Text, YStack } from 'tamagui'
import { Scorebug } from '../../components/system/Scorebug'
import { TabBar, type SystemTabId } from '../../components/system/TabBar'
import { MUTED_ALPHA } from '../../lib/sportTokens'
import { TYPE_SCALE } from '../../lib/typeScale'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

const FORBIDDEN_COPY = [/\b1[23]\s*weeks\b/i, /\$35\b/, /\b[GS]PP\b/, /\bSSP\b/] as const

/**
 * The week only: the phase lives on Program's slider, and season length and
 * the first-game date are undecided.
 */
const SAMPLES: { caption: string; week: number }[] = [
  { caption: 'First week', week: 1 },
  { caption: 'Week 4', week: 4 },
  { caption: 'Week 6', week: 6 },
  { caption: 'Two-digit week', week: 11 },
]

function ScorebugVariantsView() {
  const { sport, scheme, palette } = useFrame()
  const [opens, setOpens] = useState(0)

  return (
    <ScrollView
      testID="scorebug-variants-screen"
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: 68,
        paddingBottom: 40,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <YStack gap="$0.5">
        <Text
          fontFamily="$display"
          fontSize={TYPE_SCALE.display.size}
          lineHeight={TYPE_SCALE.display.lineHeight}
          fontWeight="700"
          color={palette.text}
        >
          SCOREBUG
        </Text>
        <Text
          fontFamily="$body"
          fontSize={TYPE_SCALE.supporting.size}
          lineHeight={TYPE_SCALE.supporting.lineHeight}
          color={palette.text}
          opacity={MUTED_ALPHA}
        >
          The week alone, and Today's press
        </Text>
      </YStack>

      {SAMPLES.map((input, index) => (
        <YStack key={input.caption} gap="$1.5">
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.caption.size}
            lineHeight={TYPE_SCALE.caption.lineHeight}
            fontWeight="700"
            letterSpacing={0.96}
            color={palette.text}
            opacity={MUTED_ALPHA}
          >
            {input.caption.toUpperCase()}
          </Text>
          <Scorebug
            sport={sport}
            scheme={scheme}
            week={input.week}
            testID={`scorebug-sample-${index}`}
          />
        </YStack>
      ))}

      <YStack gap="$1.5" pt="$1">
        <Text
          fontFamily="$body"
          fontSize={TYPE_SCALE.caption.size}
          lineHeight={TYPE_SCALE.caption.lineHeight}
          fontWeight="700"
          letterSpacing={0.96}
          color={palette.text}
          opacity={MUTED_ALPHA}
        >
          TODAY INTERACTIVE
        </Text>
        <Scorebug
          sport={sport}
          scheme={scheme}
          week={4}
          onPress={() => setOpens((count) => count + 1)}
          testID="scorebug-interactive"
        />
        <Text
          testID="scorebug-tap-count"
          fontFamily="$body"
          fontSize={TYPE_SCALE.supporting.size}
          lineHeight={TYPE_SCALE.supporting.lineHeight}
          color={palette.text}
          opacity={MUTED_ALPHA}
        >
          Program opens: {opens}
        </Text>
      </YStack>
    </ScrollView>
  )
}

function TabBarInteractiveView() {
  const { sport, scheme, palette } = useFrame()
  const [activeTab, setActiveTab] = useState<SystemTabId>('today')
  const [selectCount, setSelectCount] = useState(0)

  const handleSelect = (tab: SystemTabId) => {
    setActiveTab(tab)
    setSelectCount((n) => n + 1)
  }

  return (
    <YStack flex={1} bg={palette.background} testID="tabbar-interactive-screen">
      <YStack px="$4" pt={68} pb="$4" gap="$1">
        <Text
          fontFamily="$display"
          fontSize={TYPE_SCALE.display.size}
          lineHeight={TYPE_SCALE.display.lineHeight}
          fontWeight="700"
          color={palette.text}
        >
          TAB BAR
        </Text>
        <Text
          testID="active-tab-readout"
          fontFamily="$body"
          fontSize={TYPE_SCALE.supporting.size}
          lineHeight={TYPE_SCALE.supporting.lineHeight}
          color={palette.text}
          opacity={MUTED_ALPHA}
        >
          {`Active tab: ${activeTab} · Selections: ${selectCount}`}
        </Text>
      </YStack>

      <YStack
        flex={1}
        justify="space-between"
        bg={palette.background}
        testID="tabbar-ground-instrument"
      >
        <YStack px="$4" pt="$4" gap="$1">
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.caption.size}
            lineHeight={TYPE_SCALE.caption.lineHeight}
            fontWeight="700"
            letterSpacing={0.96}
            color={palette.text}
            opacity={MUTED_ALPHA}
          >
            INSTRUMENT GROUND
          </Text>
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.body.size}
            lineHeight={TYPE_SCALE.body.lineHeight}
            color={palette.text}
          >
            Today, History, Profile
          </Text>
        </YStack>
        <TabBar
          activeTab={activeTab}
          onSelect={handleSelect}
          sport={sport}
          scheme={scheme}
          testID="tabbar-instrument"
        />
      </YStack>

      <YStack flex={1} justify="space-between" bg={palette.board} testID="tabbar-ground-board">
        <YStack px="$4" pt="$4" gap="$1">
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.caption.size}
            lineHeight={TYPE_SCALE.caption.lineHeight}
            fontWeight="700"
            letterSpacing={0.96}
            color={palette.text}
            opacity={MUTED_ALPHA}
          >
            BOARD GROUND
          </Text>
          <Text
            fontFamily="$body"
            fontSize={TYPE_SCALE.body.size}
            lineHeight={TYPE_SCALE.body.lineHeight}
            color={palette.text}
          >
            Program
          </Text>
        </YStack>
        <TabBar
          activeTab={activeTab}
          onSelect={handleSelect}
          sport={sport}
          scheme={scheme}
          testID="tabbar-board"
        />
      </YStack>
    </YStack>
  )
}

const meta = {
  title: 'Primitives/Scorebug & TabBar',
  component: ScorebugVariantsView,
  parameters: figmaDesign('0:1'),
} satisfies Meta<typeof ScorebugVariantsView>

export default meta

export const ScorebugVariants: StoryObj<typeof meta> = {
  render: () => <ScorebugVariantsView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getAllByText(/^week$/i).length).toBeGreaterThanOrEqual(5)
    await expect(canvas.getByText('11')).toBeVisible()
    // The week alone: no phase cell, no season slot.
    await expect(canvas.queryByText(/^phase$/i)).toBeNull()
    await expect(canvas.queryByText(/\b(Build|Train|Sharpen) \d\/\d\b/)).toBeNull()
    await expect(canvas.queryByText(/^season$/i)).toBeNull()
    await expect(canvas.queryByText(/^1st game$/i)).toBeNull()

    const fullText = canvasElement.textContent ?? ''
    for (const pattern of FORBIDDEN_COPY) {
      expect(fullText).not.toMatch(pattern)
    }

    const interactive = canvas.getByTestId('scorebug-interactive')
    const counter = canvas.getByTestId('scorebug-tap-count')
    await expect(counter).toHaveTextContent('Program opens: 0')
    await expect(interactive).toHaveAttribute('aria-label', 'Week 4. Open Program.')
    // A 44pt target that hugs the readout, not a full-width invisible button.
    const box = interactive.getBoundingClientRect()
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeLessThan(200)

    await userEvent.click(interactive)
    await expect(counter).toHaveTextContent('Program opens: 1')
  },
}

export const TabBarInteractive: StoryObj<typeof meta> = {
  render: () => <TabBarInteractiveView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const instrument = within(canvas.getByTestId('tabbar-instrument'))
    const board = within(canvas.getByTestId('tabbar-board'))

    await expect(instrument.getByTestId('tab-today')).toHaveAttribute('aria-selected', 'true')
    await expect(board.getByTestId('tab-today')).toHaveAttribute('aria-selected', 'true')
    await expect(instrument.getByTestId('tab-today')).toHaveAttribute('tabindex', '0')
    await expect(instrument.getByTestId('tab-program')).toHaveAttribute('tabindex', '-1')
    await expect(canvas.getByTestId('active-tab-readout')).toHaveTextContent(
      'Active tab: today · Selections: 0'
    )

    // Arrow key navigation moves focus and activates next/prev tab inside the single-Tab-stop tablist.
    instrument.getByTestId('tab-today').focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(instrument.getByTestId('tab-program')).toHaveFocus()
    await expect(instrument.getByTestId('tab-program')).toHaveAttribute('aria-selected', 'true')
    await expect(instrument.getByTestId('tab-program')).toHaveAttribute('tabindex', '0')
    await expect(instrument.getByTestId('tab-today')).toHaveAttribute('tabindex', '-1')
    await expect(canvas.getByTestId('active-tab-readout')).toHaveTextContent(
      'Active tab: program · Selections: 1'
    )

    await userEvent.keyboard('{ArrowLeft}')
    await expect(instrument.getByTestId('tab-today')).toHaveFocus()
    await expect(instrument.getByTestId('tab-today')).toHaveAttribute('aria-selected', 'true')
    await expect(canvas.getByTestId('active-tab-readout')).toHaveTextContent(
      'Active tab: today · Selections: 2'
    )

    // Single Enter and single Space each fire onSelect exactly once (no double-fire).
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByTestId('active-tab-readout')).toHaveTextContent(
      'Active tab: today · Selections: 3'
    )
    await userEvent.keyboard(' ')
    await expect(canvas.getByTestId('active-tab-readout')).toHaveTextContent(
      'Active tab: today · Selections: 4'
    )

    let count = 4
    const sequence: SystemTabId[] = ['program', 'history', 'profile', 'today']
    for (const next of sequence) {
      count += 1
      await userEvent.click(instrument.getByTestId(`tab-${next}`))
      await expect(instrument.getByTestId(`tab-${next}`)).toHaveAttribute('aria-selected', 'true')
      await expect(board.getByTestId(`tab-${next}`)).toHaveAttribute('aria-selected', 'true')
      await expect(canvas.getByTestId('active-tab-readout')).toHaveTextContent(
        `Active tab: ${next} · Selections: ${count}`
      )
    }
  },
}
