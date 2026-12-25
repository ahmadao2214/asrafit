import type { Stage } from '../../lib/historyToys/stage'

export interface WebglToyProps {
  stage: Stage
  /** Size in points. */
  width: number
  height: number
  /** Asks for frames. Otherwise the last one stays up. */
  running: boolean
  /** Moves the scene on to this many seconds. */
  advanceTo: (seconds: number) => void
  onError: (error: Error) => void
}
