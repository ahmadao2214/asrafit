import { useEffect } from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { YStack } from 'tamagui'
import { expect, waitFor, within } from 'storybook/test'
import { Supporting } from '../../components/Typography'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

const TRAVEL = 200

// A Reanimated 4 timing animation on react-native-web, in the sport's pen.
function SlidingBar() {
  const { palette } = useFrame()
  const offset = useSharedValue(0)

  useEffect(() => {
    offset.value = withTiming(TRAVEL, { duration: 600, easing: Easing.out(Easing.cubic) })
  }, [offset])

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }))

  return (
    <YStack flex={1} justify="center" px="$5" gap="$4">
      <Supporting color={palette.text}>Slides {TRAVEL}pt on mount</Supporting>
      <Animated.View
        testID="animated-bar"
        style={[
          { width: 80, height: 24, borderRadius: 12, backgroundColor: palette.marker },
          style,
        ]}
      />
    </YStack>
  )
}

const meta = {
  title: 'Workbench/Reanimated',
  component: SlidingBar,
  parameters: figmaDesign(),
} satisfies Meta<typeof SlidingBar>

export default meta

/** translateX in px from an element's computed transform matrix. */
function translateX(element: HTMLElement): number {
  const transform = getComputedStyle(element).transform
  if (!transform || transform === 'none') return 0
  return new DOMMatrixReadOnly(transform).m41
}

export const Slides: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByTestId('animated-bar')
    // The shared value moves the bar all the way, not only part of it.
    await waitFor(() => expect(translateX(bar)).toBeCloseTo(TRAVEL, 0), { timeout: 3000 })
  },
}
