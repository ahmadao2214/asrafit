import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { expect, within } from 'storybook/test'
import { Body } from '../../components/Typography'
import { figmaDesign } from './frame/design'
import { FRAME, FRAME_INSETS, useFrame } from './frame/StoryFrame'

// What useSafeAreaInsets() returns inside the frame, with the unsafe areas shaded.
function SafeAreaProbe() {
  const { palette } = useFrame()
  const insets = useSafeAreaInsets()
  const frame = useSafeAreaFrame()
  return (
    <YStack flex={1}>
      <YStack height={insets.top} bg={palette.board} testID="inset-top" />
      <YStack flex={1} items="center" justify="center" gap="$2">
        <Body color={palette.text} testID="insets-text">
          top {insets.top} · bottom {insets.bottom}
        </Body>
        <Body color={palette.text} testID="frame-text">
          frame {frame.width}×{frame.height}
        </Body>
      </YStack>
      <YStack height={insets.bottom} bg={palette.board} testID="inset-bottom" />
    </YStack>
  )
}

const meta = {
  title: 'Workbench/Safe area',
  component: SafeAreaProbe,
  parameters: figmaDesign(),
} satisfies Meta<typeof SafeAreaProbe>

export default meta

export const Insets: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('insets-text')).toHaveTextContent(
      `top ${FRAME_INSETS.top} · bottom ${FRAME_INSETS.bottom}`
    )
    await expect(canvas.getByTestId('frame-text')).toHaveTextContent(
      `frame ${FRAME.width}×${FRAME.height}`
    )
    await expect(canvas.getByTestId('inset-top').getBoundingClientRect().height).toBe(
      FRAME_INSETS.top
    )
  },
}
