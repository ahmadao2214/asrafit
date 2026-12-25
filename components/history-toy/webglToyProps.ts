import type { Stage } from '../../lib/historyToys/stage'

export interface WebglToyProps {
  stage: Stage
  /** Size in points. */
  width: number
  height: number
  /** Asks for frames. Otherwise the last one stays up. */
  running: boolean
  /** It is on the screen in front. Coming back draws a scene at rest once more. */
  shown: boolean
  /** The most frames to draw in a second. */
  maxFps?: number
  /** Moves the scene on to this many seconds. */
  advanceTo: (seconds: number) => void
  onError: (error: Error) => void
}
