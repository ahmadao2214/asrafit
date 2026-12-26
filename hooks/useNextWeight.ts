import { useCallback, useEffect, useRef, useState } from 'react'
import {
  NO_WEIGHTS,
  WEIGHT_KINDS,
  countFor,
  countOf,
  sameWeights,
  withCount,
  type HomeWeights,
  type WeightKind,
} from '../lib/homeRack'
import type { RackView } from './useRackSaving'

interface Added {
  kind: WeightKind
  lb: number
  /** The weights they had, with the exercises they had gone back to. */
  before: HomeWeights
  /** How many changes to the workout Undo could take back then. Those made since come first. */
  changes: number
}

/** Adds the next weight up to theirs, from a row's shelf, and takes it back again. */
export function useNextWeight(at: {
  rack: RackView | undefined
  saved: HomeWeights | null | undefined
  /** How many changes to the workout Undo can take back. */
  changes: number
  /** Ends a run of taps, so those after the weight are an Undo step of their own. */
  endRun: () => void
  isLocked?: boolean
}) {
  const { rack, changes } = at
  const [added, setAdded] = useState<readonly Added[]>([])
  const last = added.at(-1)
  const now = useRef(at)
  now.current = at

  // Fewer than when it was added: a new plan let the older ones go, and Undo starts from none
  useEffect(() => {
    setAdded((all) =>
      all.some((one) => one.changes > changes)
        ? all.map((one) => ({ ...one, changes: Math.min(one.changes, changes) }))
        : all
    )
  }, [changes])

  const onNextWeight = useCallback((kind: WeightKind, lb: number, isPair: boolean) => {
    const { rack, saved, changes, endRun, isLocked } = now.current
    if (!rack || rack.step === 'saving' || isLocked) return
    endRun()
    const before = saved ?? {}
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
    const count = countOf(before[kind] ?? NO_WEIGHTS, lb)
    const next = { ...rack.value, [kind]: withCount(rack.value[kind] ?? NO_WEIGHTS, lb, count) }
    // Other weights than then: what they had gone back to was for those
    const isAsBefore = WEIGHT_KINDS.every((one) => sameWeights(next[one], before[one]))
    rack.save(next, isAsBefore ? before.keep : undefined)
  }
  return {
    onNextWeight: rack ? onNextWeight : undefined,
    /** Undefined while the last change was another one. */
    takeBack: rack && last && changes <= last.changes ? takeBack : undefined,
  }
}
