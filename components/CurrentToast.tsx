import { Toast, useToastController, useToastState } from '@tamagui/toast'
import { Button, H4, XStack, YStack, isWeb, type ColorTokens } from 'tamagui'
import { SCHEMES, isSportSlug, sportTheme, type Scheme, type SportSlug } from '../lib/sportTokens'

/** The only theme data a toast carries: the sport and scheme names, nothing about the athlete. */
export interface ToastSportTheme {
  sport: SportSlug
  scheme: Scheme
}

/**
 * The sport ground for a toast that asks for one: the sport's marker with the
 * instrument background as the words. Every sport clears AA (4.5:1) for this
 * pair in both schemes (`hero-on-instrument` in `sportContrastPairs`). Any
 * other toast keeps the app accent.
 */
export function toastSportColors(customData: unknown): { background: string; text: string } | null {
  if (!customData || typeof customData !== 'object') return null
  const theme = (customData as { sportTheme?: unknown }).sportTheme
  if (!theme || typeof theme !== 'object') return null
  const { sport, scheme } = theme as { sport?: unknown; scheme?: unknown }
  if (typeof sport !== 'string' || !isSportSlug(sport)) return null
  if (!SCHEMES.includes(scheme as Scheme)) return null
  const tokens = sportTheme(sport, scheme as Scheme)
  return {
    background: tokens.marker.hex,
    text: tokens.instrumentBackground.hex,
  }
}

export function CurrentToast() {
  const currentToast = useToastState()

  if (!currentToast || currentToast.isHandledNatively) return null

  const sportColors = toastSportColors(currentToast.customData)

  return (
    <Toast
      key={currentToast.id}
      duration={currentToast.duration}
      viewportName={currentToast.viewportName}
      enterStyle={{ opacity: 0, scale: 0.5, y: -25 }}
      exitStyle={{ opacity: 0, scale: 1, y: -20 }}
      y={isWeb ? '$12' : 0}
      bg={sportColors ? (sportColors.background as ColorTokens) : '$accent'}
      rounded="$6"
      animation="quick"
      testID="current-toast"
    >
      <YStack items="center" p="$2" gap="$2">
        <Toast.Title
          fontWeight="bold"
          color={sportColors ? (sportColors.text as ColorTokens) : undefined}
        >
          {currentToast.title}
        </Toast.Title>
        {!!currentToast.message && (
          <Toast.Description color={sportColors ? (sportColors.text as ColorTokens) : undefined}>
            {currentToast.message}
          </Toast.Description>
        )}
      </YStack>
    </Toast>
  )
}

export function ToastControl() {
  const toast = useToastController()

  return (
    <YStack gap="$2" items="center">
      <H4>Toast demo</H4>
      <XStack gap="$2" justify="center">
        <Button
          onPress={() => {
            toast.show('Successfully saved!', {
              message: "Don't worry, we've got your data.",
            })
          }}
        >
          Show
        </Button>
        <Button
          onPress={() => {
            toast.hide()
          }}
        >
          Hide
        </Button>
      </XStack>
    </YStack>
  )
}
