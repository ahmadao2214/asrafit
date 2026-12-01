import { Platform, TurboModuleRegistry } from 'react-native'

export type WebGPUModule = typeof import('react-native-webgpu')

let cached: WebGPUModule | null | undefined

/**
 * `react-native-webgpu`, or null where it can't run: Expo Go and Jest (no
 * native module), and browsers without WebGPU.
 *
 * Loaded on first use, not imported at the top of a file: the package
 * installs its native module as soon as it is evaluated and throws when the
 * module is missing, so screens that never show the figure must not load it.
 */
export function loadWebGPU(): WebGPUModule | null {
  if (cached !== undefined) return cached
  cached = null
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !('gpu' in navigator)) return null
    } else if (!TurboModuleRegistry.get('WebGPUModule')) {
      return null
    }
    cached = require('react-native-webgpu') as WebGPUModule
  } catch (error) {
    console.warn('[exercise-figure] WebGPU is not available:', error)
    cached = null
  }
  return cached
}
