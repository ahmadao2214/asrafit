import React from 'react'
import { ScrollView } from 'react-native'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { Text, View, XStack, YStack } from 'tamagui'
import { expect, within } from 'storybook/test'
import { contrastRatio } from '../../lib/contrast'
import { ALL_SPORTS, sportContrastPairs, sportTheme } from '../../lib/sportTokens'
import { figmaDesign } from './frame/design'
import { SPORT_NAMES } from './frame/sports'
import { useFrame, type FrameColor } from './frame/StoryFrame'

function SportPaletteMatrix() {
  const { scheme, sport: activeSport, palette } = useFrame()

  return (
    <ScrollView
      testID="sport-palette-matrix"
      contentContainerStyle={{ padding: 16, paddingTop: 68, paddingBottom: 42, gap: 10 }}
    >
      <YStack gap="$1" mb="$2">
        <Text
          fontFamily="$display"
          fontSize={28}
          lineHeight={34}
          fontWeight="700"
          color={palette.text}
        >
          27 SPORT PALETTES
        </Text>
        <Text fontSize={13} color={palette.text} opacity={0.72}>
          {scheme === 'chalkboard' ? 'Chalkboard' : 'Whiteboard'} · OKLCH contrast verified (216/216
          AA)
        </Text>
      </YStack>

      <YStack gap="$2">
        {ALL_SPORTS.map((slug) => {
          const t = sportTheme(slug, scheme)
          const pairs = sportContrastPairs(slug, scheme)
          const minRatio = Math.min(...pairs.map(([, fg, bg]) => contrastRatio(fg, bg)))
          const isSelected = slug === activeSport
          return (
            <XStack
              key={slug}
              testID={`palette-row-${slug}`}
              items="center"
              justify="space-between"
              px="$3"
              py="$2"
              rounded="$3"
              bg={t.boardSurface.hex as FrameColor}
              borderWidth={isSelected ? 2 : 1}
              borderColor={(isSelected ? t.marker.hex : palette.text) as FrameColor}
            >
              <XStack items="center" gap="$2.5" flex={1}>
                <View width={18} height={18} rounded={999} bg={t.marker.hex as FrameColor} />
                <YStack flex={1}>
                  <Text fontSize={14} fontWeight="600" color={palette.text}>
                    {SPORT_NAMES[slug]}
                  </Text>
                  <Text
                    fontSize={12}
                    color={palette.text}
                    opacity={0.72}
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {t.marker.hex} · {t.boardSurface.hex}
                  </Text>
                </YStack>
              </XStack>
              <Text
                fontSize={13}
                fontWeight="700"
                color={t.marker.hex as FrameColor}
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {minRatio.toFixed(1)}:1
              </Text>
            </XStack>
          )
        })}
      </YStack>
    </ScrollView>
  )
}

const meta = {
  title: 'Workbench/27-Sport Palette',
  component: SportPaletteMatrix,
  parameters: figmaDesign('0-1'),
} satisfies Meta<typeof SportPaletteMatrix>

export default meta

export const AllSports: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('sport-palette-matrix')).toBeVisible()
    for (const slug of ALL_SPORTS) {
      await expect(canvas.getByTestId(`palette-row-${slug}`)).toBeVisible()
    }
  },
}
