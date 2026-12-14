import React, { useState } from 'react'
import { Pressable, ScrollView } from 'react-native'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { Text, View, XStack, YStack } from 'tamagui'
import { expect, userEvent, within } from 'storybook/test'
import { SportBoard } from '../../components/board/SportBoard'
import { SPORT_BOARDS } from '../../lib/drawingSlots'
import {
  BOARD_VARIANTS,
  PILOT_SPORTS,
  boardSpecFor,
  hasBespokeBoard,
  type BoardVariant,
} from '../../lib/sportBoards'
import { ALL_SPORTS, sportTheme, type SportSlug } from '../../lib/sportTokens'
import { figmaDesign } from './frame/design'
import { SPORT_NAMES } from './frame/sports'
import { useFrame, type FrameColor } from './frame/StoryFrame'

const VARIANT_META: Record<BoardVariant, { title: string; animated: boolean }> = {
  stage1: { title: 'Stage 1', animated: true },
  stage2: { title: 'Stage 2', animated: true },
  stage3: { title: 'Stage 3', animated: true },
  stage4: { title: 'Stage 4', animated: true },
  reveal: { title: 'Reveal', animated: true },
  program: { title: 'Program', animated: false },
  paywallStill: { title: 'Paywall Still', animated: false },
  finishStrip: { title: 'Finish Strip', animated: true },
  nextLeg: { title: 'Next Leg', animated: true },
}

function ToolbarPill({
  label,
  active = false,
  pressed,
  onPress,
  palette,
  scheme,
  sport,
  testID,
}: {
  label: string
  active?: boolean
  /** Present for toggle pills so assistive tech announces pressed state; omit for one-shot actions. */
  pressed?: boolean
  onPress: () => void
  palette: ReturnType<typeof useFrame>['palette']
  scheme: ReturnType<typeof useFrame>['scheme']
  sport: ReturnType<typeof useFrame>['sport']
  testID?: string
}) {
  const t = sportTheme(sport, scheme)
  // palette.button is the inverted neutral button surface (chalk on chalkboard, ink on whiteboard),
  // so text on top of it uses the opposite ink/chalk token for crisp contrast.
  const buttonInk = (scheme === 'chalkboard' ? t.ink.hex : t.chalk.hex) as FrameColor
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={pressed !== undefined ? { selected: pressed } : undefined}
      aria-pressed={pressed}
      style={({ pressed: isDown }) => ({
        transform: [{ scale: isDown ? 0.96 : 1 }],
      })}
    >
      <View
        minH={44}
        px="$3.5"
        py="$2"
        justify="center"
        items="center"
        rounded="$2"
        bg={active ? palette.board : palette.button}
        borderWidth={1.5}
        borderColor={active ? palette.marker : palette.button}
      >
        <Text
          fontSize={13}
          fontWeight="700"
          color={active ? palette.text : buttonInk}
          selectable={false}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  )
}

function PendingBoardNotice({ sport, scheme, sportName, palette }: ReturnType<typeof useFrame>) {
  const t = sportTheme(sport, scheme)
  const slot = SPORT_BOARDS[sport]
  return (
    <YStack
      testID="board-pending-notice"
      flex={1}
      bg={t.boardSurface.hex as FrameColor}
      px="$4"
      pt={68}
      pb={38}
      justify="center"
      gap="$3"
    >
      <Text
        fontFamily="$display"
        fontSize={28}
        lineHeight={34}
        fontWeight="700"
        color={palette.text}
      >
        {sportName.toUpperCase()}
      </Text>
      <YStack
        p="$4"
        rounded="$3"
        gap="$2"
        bg={t.instrumentBackground.hex as FrameColor}
        borderWidth={1}
        borderColor={t.marker.hex as FrameColor}
      >
        <Text fontSize={14} fontWeight="700" color={t.marker.hex as FrameColor}>
          BOARD PENDING · PHASE 2B
        </Text>
        <Text fontSize={14} color={palette.text}>
          Gate 2 covers the 5 pilot boards (Basketball, Soccer, Track, Baseball, Swimming). Bespoke{' '}
          {sportName} field geometry lands in Phase 2B after Gate 2 sign-off.
        </Text>
        <Text fontSize={12} color={palette.text} opacity={0.72}>
          SLOT_TABLE contract: surface={slot.surface} · finish={slot.finish} · ball={slot.ball} ·
          marker={t.marker.hex}
        </Text>
      </YStack>
    </YStack>
  )
}

function SportContactSheet({
  sports,
  title,
  subtitle,
  sheetTestID,
  cardPrefix,
}: {
  sports: readonly SportSlug[]
  title: string
  subtitle: string
  sheetTestID: string
  cardPrefix: string
}) {
  const { sport, scheme, palette } = useFrame()
  const [sheetVariant, setSheetVariant] = useState<'program' | 'reveal'>('program')
  const [replayTick, setReplayTick] = useState(0)

  const selectVariant = (next: 'program' | 'reveal') => {
    setSheetVariant(next)
  }

  return (
    <ScrollView
      testID={sheetTestID}
      contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}
    >
      <XStack flexWrap="wrap" items="center" justify="space-between" gap="$3">
        <YStack gap="$1">
          <Text
            fontFamily="$display"
            fontSize={28}
            lineHeight={34}
            fontWeight="700"
            color={palette.text}
          >
            {title}
          </Text>
          <Text fontSize={13} color={palette.text} opacity={0.8}>
            {scheme === 'chalkboard' ? 'Chalkboard' : 'Whiteboard'} · {subtitle}
          </Text>
        </YStack>

        <XStack flexWrap="wrap" items="center" gap="$2">
          <ToolbarPill
            label="Program (still)"
            active={sheetVariant === 'program'}
            pressed={sheetVariant === 'program'}
            onPress={() => selectVariant('program')}
            palette={palette}
            scheme={scheme}
            sport={sport}
            testID={`${cardPrefix}-mode-program`}
          />
          <ToolbarPill
            label="Reveal (animated)"
            active={sheetVariant === 'reveal'}
            pressed={sheetVariant === 'reveal'}
            onPress={() => selectVariant('reveal')}
            palette={palette}
            scheme={scheme}
            sport={sport}
            testID={`${cardPrefix}-mode-reveal`}
          />
          {sheetVariant === 'reveal' ? (
            <ToolbarPill
              label="Replay"
              onPress={() => setReplayTick((n) => n + 1)}
              palette={palette}
              scheme={scheme}
              sport={sport}
              testID={`${cardPrefix}-replay`}
            />
          ) : null}
        </XStack>
      </XStack>

      <XStack flexWrap="wrap" gap="$3" items="stretch">
        {sports.map((slug) => {
          const spec = boardSpecFor(slug)
          const t = sportTheme(slug, scheme)
          return (
            <YStack
              key={slug}
              testID={`${cardPrefix}-card-${slug}`}
              gap="$2"
              p="$2.5"
              rounded="$3"
              bg={t.boardSurface.hex as FrameColor}
              borderWidth={1}
              borderColor={palette.text}
              style={{ flexGrow: 1, flexBasis: 185, minWidth: 175, maxWidth: 250 }}
            >
              <YStack gap="$0.5">
                <Text fontSize={14} fontWeight="700" color={palette.text}>
                  {SPORT_NAMES[slug]}
                </Text>
                <Text fontSize={12} fontWeight="600" color={t.marker.hex as FrameColor}>
                  {spec.surface} · {spec.finish}
                </Text>
              </YStack>
              <View rounded="$2" overflow="hidden" flex={1} justify="center">
                <SportBoard
                  key={`${slug}-${replayTick}`}
                  sport={slug}
                  scheme={scheme}
                  variant={sheetVariant}
                  testID={`${cardPrefix}-board-${slug}`}
                />
              </View>
            </YStack>
          )
        })}
      </XStack>
    </ScrollView>
  )
}

function PilotContactSheet() {
  return (
    <SportContactSheet
      sports={PILOT_SPORTS}
      title="5-SPORT PILOT BOARDS"
      subtitle="Side-by-side pilot comparison"
      sheetTestID="pilot-contact-sheet"
      cardPrefix="pilot"
    />
  )
}

function AllTwentySevenContactSheet() {
  return (
    <SportContactSheet
      sports={ALL_SPORTS}
      title="ALL 27 SPORT BOARDS"
      subtitle="Every seeded sport · bespoke parametric geometry"
      sheetTestID="all-27-contact-sheet"
      cardPrefix="all27"
    />
  )
}

function ActiveSportProgram() {
  const frame = useFrame()
  const { sport, scheme, sportName, palette } = frame
  if (!hasBespokeBoard(sport)) {
    return <PendingBoardNotice {...frame} />
  }
  const t = sportTheme(sport, scheme)

  // Budget inside 402×874 frame: top(68) + header(52) + gap(12) + program(548) + gap(12) + strip(124) + bottom(38) = 854 <= 874.
  return (
    <YStack flex={1} bg={t.boardSurface.hex as FrameColor} px="$4" pt={68} pb={38} gap="$3">
      <YStack gap="$0.5">
        <Text
          fontFamily="$display"
          fontSize={28}
          lineHeight={34}
          fontWeight="700"
          color={palette.text}
        >
          {sportName.toUpperCase()}
        </Text>
        <Text fontSize={13} color={palette.text} opacity={0.72}>
          Program board & finish strip · {scheme}
        </Text>
      </YStack>
      <View items="center" rounded="$3" overflow="hidden">
        <SportBoard
          sport={sport}
          scheme={scheme}
          variant="program"
          testID="active-program-board"
          style={{ width: 266, height: 548 }}
        />
      </View>
      <View rounded="$2" overflow="hidden">
        <SportBoard
          sport={sport}
          scheme={scheme}
          variant="finishStrip"
          testID="active-finish-strip"
          style={{ height: 124 }}
        />
      </View>
    </YStack>
  )
}

function ActiveSportAllVariants() {
  const frame = useFrame()
  const { sport, scheme, sportName, palette } = frame
  const [replayAllTick, setReplayAllTick] = useState(0)
  const [cardTicks, setCardTicks] = useState<Partial<Record<BoardVariant, number>>>({})

  if (!hasBespokeBoard(sport)) {
    return <PendingBoardNotice {...frame} />
  }

  const t = sportTheme(sport, scheme)
  const replayOne = (variant: BoardVariant) => {
    setCardTicks((prev) => ({ ...prev, [variant]: (prev[variant] ?? 0) + 1 }))
  }

  return (
    <ScrollView
      testID="all-variants-list"
      contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}
    >
      <XStack flexWrap="wrap" items="center" justify="space-between" gap="$3">
        <YStack gap="$0.5">
          <Text
            fontFamily="$display"
            fontSize={28}
            lineHeight={34}
            fontWeight="700"
            color={palette.text}
          >
            {sportName.toUpperCase()} · 9 VARIANTS
          </Text>
          <Text fontSize={13} color={palette.text} opacity={0.8}>
            {scheme === 'chalkboard' ? 'Chalkboard' : 'Whiteboard'} · Click any animated card or
            Replay all
          </Text>
        </YStack>

        <ToolbarPill
          label="Replay animations"
          onPress={() => setReplayAllTick((n) => n + 1)}
          palette={palette}
          scheme={scheme}
          sport={sport}
          testID="variants-replay-all"
        />
      </XStack>

      <XStack flexWrap="wrap" gap="$3" items="stretch">
        {BOARD_VARIANTS.map((variant: BoardVariant) => {
          const info = VARIANT_META[variant]
          const boardKey = info.animated
            ? `${variant}-${replayAllTick}-${cardTicks[variant] ?? 0}`
            : variant
          const previewStyle =
            variant === 'program'
              ? { width: 104, height: 214 }
              : variant === 'finishStrip' || variant === 'nextLeg'
                ? { width: '100%' as const }
                : { width: 185, height: 180 }

          const card = (
            <YStack
              gap="$2"
              p="$2.5"
              rounded="$3"
              bg={t.boardSurface.hex as FrameColor}
              borderWidth={1}
              borderColor={palette.text}
              flex={1}
            >
              <XStack items="center" justify="space-between" gap="$2">
                <Text fontSize={13} fontWeight="700" color={palette.text}>
                  {info.title}
                </Text>
                <Text
                  fontSize={11}
                  fontWeight="700"
                  color={(info.animated ? t.marker.hex : palette.text) as FrameColor}
                  opacity={info.animated ? 1 : 0.8}
                >
                  {info.animated ? 'Animated' : 'Still'}
                </Text>
              </XStack>
              <View
                height={216}
                items="center"
                justify="center"
                rounded="$2"
                overflow="hidden"
                bg={t.boardSurface.hex as FrameColor}
              >
                <SportBoard
                  key={boardKey}
                  sport={sport}
                  scheme={scheme}
                  variant={variant}
                  testID={`variant-board-${variant}`}
                  style={previewStyle}
                />
              </View>
            </YStack>
          )

          return (
            <View
              key={variant}
              style={{ flexGrow: 1, flexBasis: 205, minWidth: 195, maxWidth: 260 }}
            >
              {info.animated ? (
                <Pressable
                  onPress={() => replayOne(variant)}
                  accessibilityRole="button"
                  accessibilityLabel={`Replay ${info.title} animation`}
                  style={{ flex: 1 }}
                >
                  {card}
                </Pressable>
              ) : (
                card
              )}
            </View>
          )
        })}
      </XStack>
    </ScrollView>
  )
}

const meta = {
  title: 'Workbench/SportBoard',
  component: ActiveSportProgram,
  parameters: figmaDesign('43-1369'),
} satisfies Meta<typeof ActiveSportProgram>

export default meta

export const ProgramAndStrip: StoryObj<typeof meta> = {
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    if (!hasBespokeBoard(sport)) {
      await expect(canvas.getByTestId('board-pending-notice')).toBeVisible()
      return
    }
    const frameEl = canvas.getByTestId('story-frame')
    const programEl = canvas.getByTestId('active-program-board')
    const stripEl = canvas.getByTestId('active-finish-strip')
    await expect(programEl).toBeVisible()
    await expect(stripEl).toBeVisible()
    const frameRect = frameEl.getBoundingClientRect()
    const stripRect = stripEl.getBoundingClientRect()
    // Ensure the finish strip renders cleanly inside the 402×874 phone frame (never clipped below fold).
    expect(stripRect.top).toBeGreaterThanOrEqual(frameRect.top)
    expect(stripRect.bottom).toBeLessThanOrEqual(frameRect.bottom)
    expect(stripRect.height).toBeGreaterThanOrEqual(100)
  },
}

export const AllTwentySevenSports: StoryObj<typeof meta> = {
  name: 'All 27 Sports (Contact Sheet)',
  parameters: { frame: 'fluid' },
  render: () => <AllTwentySevenContactSheet />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('all-27-contact-sheet')).toBeVisible()
    for (const slug of ALL_SPORTS) {
      await expect(canvas.getByTestId(`all27-board-${slug}`)).toBeVisible()
    }
  },
}

export const PilotContactSheetStory: StoryObj<typeof meta> = {
  name: 'Pilot Contact Sheet (5 Sports)',
  parameters: { frame: 'fluid' },
  render: () => <PilotContactSheet />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('pilot-contact-sheet')).toBeVisible()
    for (const slug of PILOT_SPORTS) {
      await expect(canvas.getByTestId(`pilot-board-${slug}`)).toBeVisible()
    }
    const programBtn = canvas.getByTestId('pilot-mode-program')
    const revealBtn = canvas.getByTestId('pilot-mode-reveal')
    const liveRegion = canvas.getByTestId('pilot-board-basketball-live-region')
    const expectedAnnouncement =
      'Basketball training play showing Build, Train, and Sharpen leading to your first game.'

    await expect(programBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(revealBtn).toHaveAttribute('aria-pressed', 'false')

    // Program → Reveal #1
    await userEvent.click(revealBtn)
    await expect(revealBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(liveRegion).toHaveTextContent(expectedAnnouncement)

    // Reveal → Program (clears stale announcement)
    await userEvent.click(programBtn)
    await expect(programBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(liveRegion).toHaveTextContent('')

    // Program → Reveal #2 (keeps board mounted and emits a fresh announcement)
    await userEvent.click(revealBtn)
    await expect(liveRegion).toHaveTextContent(expectedAnnouncement)

    // Restore default Program view for deterministic contact-sheet captures.
    await userEvent.click(programBtn)
    await expect(programBtn).toHaveAttribute('aria-pressed', 'true')
  },
}

export const AllNineVariants: StoryObj<typeof meta> = {
  name: 'All 9 Variants',
  parameters: { frame: 'fluid' },
  render: () => <ActiveSportAllVariants />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    if (!hasBespokeBoard(sport)) {
      await expect(canvas.getByTestId('board-pending-notice')).toBeVisible()
      return
    }
    await expect(canvas.getByTestId('all-variants-list')).toBeVisible()
    for (const variant of BOARD_VARIANTS) {
      await expect(canvas.getByTestId(`variant-board-${variant}`)).toBeVisible()
    }
  },
}
