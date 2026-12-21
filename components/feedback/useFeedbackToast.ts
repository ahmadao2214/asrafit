import { useContext } from 'react'
import { useToastController } from '@tamagui/toast'
import { useSportScheme } from '../../hooks/useSportScheme'
import { DEFAULT_SPORT, resolveSportSlug, type Scheme, type Sport } from '../../lib/sportTokens'
import type { ToastSportTheme } from '../CurrentToast'
import { SystemThemeContext } from '../system'

export interface FeedbackToastTheme {
  /** The athlete's sport. Falls back to the surrounding system theme, then the default sport. */
  sport?: Sport | string
  /** Falls back to the surrounding system theme, then the device scheme. */
  scheme?: Scheme
}

/**
 * Wraps Tamagui's toast controller so screens rendered without ToastProvider
 * (such as isolated unit tests) degrade gracefully instead of throwing.
 *
 * The toast renders in `CurrentToast`, above auth and Convex, so the sheet
 * resolves the athlete's sport and scheme here (the same way
 * `FeedbackSheetFrame` does) and hands only those two names to the renderer.
 */
export function useFeedbackToast({ sport, scheme }: FeedbackToastTheme = {}) {
  const ctx = useContext(SystemThemeContext)
  const deviceScheme = useSportScheme()
  const sportTheme: ToastSportTheme = {
    sport: resolveSportSlug(sport ?? ctx?.sport ?? DEFAULT_SPORT),
    scheme: scheme ?? ctx?.scheme ?? deviceScheme,
  }

  try {
    const controller = useToastController()
    return {
      show: (title: string, message?: string) => {
        try {
          controller?.show(title, {
            ...(message ? { message } : {}),
            customData: { sportTheme },
          })
        } catch {
          // No-op if toast viewport is unavailable
        }
      },
    }
  } catch {
    return {
      show: () => {},
    }
  }
}
