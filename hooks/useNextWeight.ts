import { useCallback, useRef, useState } from 'react'
import {
  NO_WEIGHTS,
  countFor,
  countOf,
  withCount,
  type HomeWeights,
  type WeightKind,
} from '../lib/homeRack'
import type { RackView } from './useRackSaving'

interface Added {
  kind: WeightKind
  lb: number
  /** How many of it they had. */
  before: ReturnType<typeof countOf>
  /** How many changes to the workout Undo could take back then. Those made since come first. */
  changes: number
}

/** Adds the next weight up to theirs, from a row's shelf, and takes it back again. */
export function useNextWeight(at: {
  rack: RackView | undefined
  saved: HomeWeights | null | undefined
  /** How many changes to the workout Undo can take back. */
  changes: number
  isLocked?: boolean
}) {
  const { rack, changes } = at
  const [added, setAdded] = useState<readonly Added[]>([])
  const last = added.at(-1)
  const now = useRef(at)
  now.current = at

  const onNextWeight = useCallback((kind: WeightKind, lb: number, isPair: boolean) => {
    const { rack, saved, changes, isLocked } = now.current
    if (!rack || rack.step === 'saving' || isLocked) return
    const before = countOf(saved?.[kind] ?? NO_WEIGHTS, lb)
    // One that failed to save is still here: this tries it again
    setAdded((all) => [
      ...all.filter((one) => one.kind !== kind || one.lb !== lb),
      { kind, lb, before, changes },
    ])
    const owned = rack.value[kind] ?? NO_WEIGHTS
    rack.save({
      ...rack.value,
      [kind]: withCount(owned, lb, countFor(owned, lb, kind, isPair)),
    })
  }, [])
  const takeBack = () => {
    if (!rack || !last || at.isLocked) return
    const { kind, lb, before } = last
    setAdded(added.slice(0, -1))
    rack.save({ ...rack.value, [kind]: withCount(rack.value[kind] ?? NO_WEIGHTS, lb, before) })
  }
  return {
    onNextWeight: rack ? onNextWeight : undefined,
    /** Undefined while the last change was another one. */
    takeBack: rack && last && changes <= last.changes ? takeBack : undefined,
  }
}
