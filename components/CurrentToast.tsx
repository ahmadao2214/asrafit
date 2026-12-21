import { Toast, useToastController, useToastState } from '@tamagui/toast'
import { Button, H4, XStack, YStack, isWeb, type ColorTokens } from 'tamagui'
import { SCHEMES, isSportSlug, sportTheme, type Scheme, type SportSlug } from '../lib/sportTokens'

/** The only theme data a toast carries: the sport and scheme names, nothing about the athlete. */
export interface ToastSportTheme {
  sport: SportSlug
  scheme: Scheme
}

/** Use the sport marker as ink on the same ground as the feedback sheet. */
export function toastSportColors(customData: unknown) {
  if (!customData || typeof customData !== 'object') return null
  const theme = (customData as { sportTheme?: unknown }).sportTheme
  if (!theme || typeof theme !== 'object') return null
  const { sport, scheme } = theme as { sport?: unknown; scheme?: unknown }
  if (typeof sport !== 'string' || !isSportSlug(sport)) return null
  if (!SCHEMES.includes(scheme as Scheme)) return null
  const tokens = sportTheme(sport, scheme as Scheme)
  return {
    background: tokens.instrumentBackground.hex as ColorTokens,
    title: tokens.marker.hex as ColorTokens,
    message: (scheme === 'chalkboard' ? tokens.chalk.hex : tokens.ink.hex) as ColorTokens,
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
      bg={sportColors?.background ?? '$accent'}
      {...(sportColors ? { borderColor: sportColors.title, borderWidth: 1 } : {})}
      rounded="$6"
      animation="quick"
      testID="current-toast"
    >
      <YStack items="center" p="$2" gap="$2">
        <Toast.Title fontWeight="bold" color={sportColors?.title}>
          {currentToast.title}
        </Toast.Title>
        {!!currentToast.message && (
          <Toast.Description color={sportColors?.message}>{currentToast.message}</Toast.Description>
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
