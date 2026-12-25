import type { WebglToyProps } from './webglToyProps'

/** Phones have WebGPU. Only a browser draws with WebGL: WebglToy.web.tsx. */
export const canUseWebgl = () => false

export function WebglToy(_props: WebglToyProps) {
  return null
}
