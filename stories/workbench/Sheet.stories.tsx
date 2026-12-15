import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { Button, Sheet, YStack } from 'tamagui'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { Body, SectionTitle, Supporting } from '../../components/Typography'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

// A Tamagui Sheet, opened by a press, as the app's sheets are.
function SheetDemo() {
  const { palette } = useFrame()
  const [open, setOpen] = useState(false)
  return (
    <YStack flex={1} items="center" justify="center">
      <Button
        testID="open-sheet"
        onPress={() => setOpen(true)}
        bg={palette.button}
        color={palette.background}
      >
        Edit set
      </Button>
      <Sheet modal open={open} onOpenChange={setOpen} snapPoints={[55]} dismissOnSnapToBottom>
        <Sheet.Overlay />
        <Sheet.Handle />
        <Sheet.Frame testID="sheet-frame" p="$5" gap="$4" bg={palette.background}>
          <SectionTitle color={palette.text}>Set 2</SectionTitle>
          <Body color={palette.text}>8 reps at 135 lb</Body>
          <Supporting color={palette.text} testID="sheet-body">
            The sheet is open.
          </Supporting>
        </Sheet.Frame>
      </Sheet>
    </YStack>
  )
}

const meta = {
  title: 'Workbench/Sheet',
  component: SheetDemo,
  parameters: figmaDesign(),
} satisfies Meta<typeof SheetDemo>

export default meta

export const Opens: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByTestId('open-sheet'))
    // The sheet portals out of the story root.
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(page.getByTestId('sheet-body')).toBeVisible(), { timeout: 3000 })
    await expect(page.getByText('8 reps at 135 lb')).toBeVisible()
  },
}
