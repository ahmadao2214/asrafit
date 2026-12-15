import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { YStack } from 'tamagui'
import { expect, waitFor, within } from 'storybook/test'
import { SportIcon } from '../../components/sport-icon/SportIcon'
import { Body } from '../../components/Typography'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

const SIZE = 120

// The toolbar's sport as the app draws it: its Lottie rest pose in a circle.
function SportIconProbe() {
  const { sport, sportName, palette } = useFrame()
  return (
    <YStack flex={1} items="center" justify="center" gap="$4">
      {/* SportIcon takes a sport name; its slug is the toolbar value. */}
      <SportIcon name={sport} size={SIZE} testID="sport-icon" />
      <Body color={palette.text} testID="sport-name">
        {sportName}
      </Body>
    </YStack>
  )
}

const meta = {
  title: 'Workbench/Sport icon',
  component: SportIconProbe,
  parameters: figmaDesign(),
} satisfies Meta<typeof SportIconProbe>

export default meta

export const Still: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const icon = within(canvasElement).getByTestId('sport-icon')
    await waitFor(
      () => {
        const canvas = icon.querySelector('canvas')
        expect(canvas).not.toBeNull()
        const box = canvas!.getBoundingClientRect()
        expect([Math.round(box.width), Math.round(box.height)]).toEqual([SIZE, SIZE])
        // lottie-react-native's web build sizes its player from `webStyle` and
        // drops `style`. Without it the player is only `100%` of whatever holds
        // it, so it must carry the icon size itself.
        const player = canvas!.parentElement!
        expect([player.style.width, player.style.height]).toEqual([`${SIZE}px`, `${SIZE}px`])
      },
      { timeout: 5000 }
    )
  },
}
