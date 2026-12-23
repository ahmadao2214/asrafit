import type { useConfiguration } from 'tamagui'

type AnimationDriver = NonNullable<ReturnType<typeof useConfiguration>['animationDriver']>
type Listener = (value: number) => void
type AnimatedNumber = ReturnType<AnimationDriver['useAnimatedNumber']>

const wrapped = new WeakMap<AnimationDriver, AnimationDriver>()

/**
 * Tamagui's CSS driver takes listeners for an animated number but never calls them, so on
 * web a sheet doesn't learn that a drag moved it. When the drag ends it thinks it is already
 * at its snap point, and stays where it was let go (#464). This reports each value as it is
 * set, and leaves the rest of the driver alone.
 */
export function reportingDriver(driver: AnimationDriver): AnimationDriver {
  const existing = wrapped.get(driver)
  if (existing) return existing
  // An instance is stable for the life of its number, so the listeners hang off it.
  const listeners = new WeakMap<object, Listener>()
  const next: AnimationDriver = {
    ...driver,
    useAnimatedNumber(initial) {
      const number = driver.useAnimatedNumber(initial)
      return {
        ...number,
        setValue(...args: Parameters<AnimatedNumber['setValue']>) {
          number.setValue(...args)
          listeners.get(number.getInstance())?.(args[0])
        },
      }
    },
    useAnimatedNumberReaction({ value }, onValue) {
      // The sheet passes one stable callback, and needs it before its first layout effect.
      listeners.set(value.getInstance(), onValue)
    },
  }
  wrapped.set(driver, next)
  return next
}
