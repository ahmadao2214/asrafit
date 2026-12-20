import type { ComponentType } from 'react'
import { Platform, requireOptionalNativeModule } from 'expo'
import type { ObserveConfig } from 'expo-observe'
import type { ObserveConsentValue } from './observe'

type ObservePackage = typeof import('expo-observe')

/**
 * Loads `expo-observe` only where its native code exists.
 *
 * The package's entry calls `requireNativeModule('ExpoObserve')` (and
 * `ExpoAppMetrics` through expo-app-metrics) as soon as it is imported, which
 * throws in a binary built without them: Expo Go, and store builds from before
 * #360. A static import crashed those apps at launch (#366). Everything the app
 * does with Observe goes through here instead, and each call is a no-op where
 * the native modules are missing. Builds that have them behave as before.
 *
 * Web uses the package's own web module, which needs no native code.
 */
function loadObserve(): ObservePackage | null {
  if (
    Platform.OS !== 'web' &&
    (!requireOptionalNativeModule('ExpoObserve') || !requireOptionalNativeModule('ExpoAppMetrics'))
  ) {
    return null
  }
  try {
    return require('expo-observe') as ObservePackage
  } catch (error) {
    // A native piece this check doesn't know about: run without Observe rather than crash.
    if (__DEV__) console.warn('Expo Observe failed to load; running without it.', error)
    return null
  }
}

const observe = loadObserve()

/** Whether this binary has Observe. False in Expo Go and builds from before #360. */
export const observeAvailable = observe !== null

/** `Observe.configure`, where Observe exists. */
export function configureObserve(config: ObserveConfig): void {
  observe?.Observe.configure(config)
}

/** `Observe.markInteractive`, where Observe exists. */
export function markObserveInteractive(
  options?: Parameters<ObservePackage['Observe']['markInteractive']>[0]
): void {
  observe?.Observe.markInteractive(options)
}

/** `Observe.setConsent`, where Observe exists; resolves at once otherwise. */
export function setObserveConsent(consent: ObserveConsentValue): Promise<void> {
  return observe ? observe.Observe.setConsent(consent) : Promise.resolve()
}

/** `ObserveRoot.wrap` (Time to First Render), or the component as it is without Observe. */
export function wrapObserveRoot<P extends Record<string, unknown>>(
  Component: ComponentType<P>
): ComponentType<P> {
  return observe ? observe.ObserveRoot.wrap(Component) : Component
}
