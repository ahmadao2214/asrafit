import React from 'react'
import { ScrollView } from 'react-native'
import LottieView from 'lottie-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, within } from 'storybook/test'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { getSportAnimation } from '../../lib/sportAnimations'
import { ALL_SPORTS } from '../../lib/sportTokens'
import { Caption, Overline, SystemThemeProvider, useSystemRoles } from '../../components/system'
import {
  PINNED_SPORTS,
  SPORT_DISPLAY_NAMES,
} from '../../components/screens/onboarding/FirstRunSportScreen'
import { SportBoard } from '../../components/board/SportBoard'
import { SportMark } from '../../components/sport-icon/SportMark'
import { useFrame } from './frame/StoryFrame'

/**
 * Every sport's mark, in three finishes, beside the colour file it replaces.
 * The drawings come from scripts/sport-marks/build.mjs. The sport toolbar
 * changes the colour roles. It does not hide the other sports.
 */

const PINNED = new Set<string>(PINNED_SPORTS)
const SPORTS = [...PINNED_SPORTS, ...ALL_SPORTS.filter((slug) => !PINNED.has(slug))]
const COLUMN = 78
const MARK = 60

function ObjectMark({ slug, size }: { slug: string; size: number }) {
  const source = getSportAnimation(slug)
  const reduced = useReducedMotion()
  if (!source) return null
  return (
    <LottieView
      source={source}
      autoPlay={reduced === false}
      loop={false}
      style={{ width: size, height: size }}
      webStyle={{ width: size, height: size }}
    />
  )
}

function ChoicesStory() {
  const { sport, scheme } = useFrame()
  const insets = useSafeAreaInsets()
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ChoicesBody insetsTop={insets.top} insetsBottom={insets.bottom} />
    </SystemThemeProvider>
  )
}

function ChoicesBody({ insetsTop, insetsBottom }: { insetsTop: number; insetsBottom: number }) {
  const roles = useSystemRoles()
  const { scheme } = useFrame()
  const marker = String(roles.marker)
  const words = String(roles.words)
  const ground = String(roles.boardSurface)
  return (
    <ScrollView style={{ flex: 1, backgroundColor: ground }}>
      <YStack pt={insetsTop + 12} pb={insetsBottom + 16} px="$4" gap="$2">
        <Overline>Icon directions</Overline>

        <XStack gap="$2">
          <Caption width={COLUMN} testID="icon-object">
            Object
          </Caption>
          <Caption width={COLUMN} testID="icon-line">
            Line
          </Caption>
          <Caption width={COLUMN} testID="icon-tint">
            Tint
          </Caption>
          <Caption width={COLUMN} testID="icon-solid">
            Solid
          </Caption>
        </XStack>

        {SPORTS.map((slug) => (
          <YStack key={slug} gap="$1" testID={`icon-row-${slug}`}>
            <Caption>{SPORT_DISPLAY_NAMES[slug]}</Caption>
            <XStack gap="$2" items="center">
              <YStack width={COLUMN} height={MARK}>
                <ObjectMark slug={slug} size={MARK} />
              </YStack>
              <YStack width={COLUMN} height={MARK}>
                <SportMark
                  sport={slug}
                  size={MARK}
                  finish="line"
                  color={marker}
                  ground={ground}
                  testID={`icon-line-${slug}`}
                />
              </YStack>
              <YStack width={COLUMN} height={MARK}>
                <SportMark sport={slug} size={MARK} finish="tint" color={marker} ground={ground} />
              </YStack>
              <YStack width={COLUMN} height={MARK}>
                <SportMark sport={slug} size={MARK} finish="solid" color={marker} ground={ground} />
              </YStack>
            </XStack>
          </YStack>
        ))}

        <Overline mt="$3">The play as the mark</Overline>
        <Caption>Each sport's own board, small. No ball.</Caption>
        <XStack gap="$2" flexWrap="wrap" testID="icon-play">
          {PINNED_SPORTS.map((slug) => (
            <YStack key={slug} width={108} gap="$1">
              <SportBoard
                sport={slug}
                scheme={scheme}
                variant="paywallStill"
                style={{ width: 108, height: 105, borderRadius: 8, overflow: 'hidden' }}
              />
              <Caption>{SPORT_DISPLAY_NAMES[slug]}</Caption>
            </YStack>
          ))}
        </XStack>

        <Overline mt="$3">At row size, 28pt</Overline>
        <Caption>Not picked: Line in the words colour.</Caption>
        <XStack gap="$3" flexWrap="wrap" testID="icon-rowsize-line">
          {SPORTS.map((slug) => (
            <SportMark
              key={slug}
              sport={slug}
              size={28}
              finish="line"
              color={words}
              ground={ground}
            />
          ))}
        </XStack>
        <Caption>Picked: Solid in the marker.</Caption>
        <XStack gap="$3" flexWrap="wrap" testID="icon-rowsize-solid">
          {SPORTS.map((slug) => (
            <SportMark
              key={slug}
              sport={slug}
              size={28}
              finish="solid"
              color={marker}
              ground={ground}
            />
          ))}
        </XStack>

        <Caption>
          Object is the color file we already have. Line, Tint, and Solid are one drawing with three
          finishes.
        </Caption>
      </YStack>
    </ScrollView>
  )
}

const meta = {
  title: 'Page 01 · Onboarding/Choices',
  component: ChoicesStory,
} satisfies Meta<typeof ChoicesStory>

export default meta

export const IconDirections: StoryObj<typeof meta> = {
  render: () => <ChoicesStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('icon-object')).toBeVisible()
    await expect(canvas.getByTestId('icon-line')).toBeVisible()
    await expect(canvas.getByTestId('icon-tint')).toBeVisible()
    await expect(canvas.getByTestId('icon-solid')).toBeVisible()
    for (const slug of SPORTS) {
      await expect(canvas.getByTestId(`icon-row-${slug}`)).toBeInTheDocument()
      await expect(canvas.getByTestId(`icon-line-${slug}`)).toBeInTheDocument()
    }
    await expect(canvas.getByTestId('icon-play')).toBeInTheDocument()
    await expect(canvas.getByTestId('icon-rowsize-line')).toBeInTheDocument()
    await expect(canvas.getByTestId('icon-rowsize-solid')).toBeInTheDocument()
  },
}
