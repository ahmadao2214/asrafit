/**
 * Fits a workout to the time the athlete asks for. Pure: the phone draws with
 * it and the server saves with it, so both always pick the same exercises.
 *
 * Short on time, sets and exercises are taken away in a fixed order. The first
 * lift always stays. With time left, each lift gets one more set and heavy
 * lifts rest longer. When that is full, exercises are added. What the athlete
 * set by hand is never touched here, but its minutes count.
 */
import {
  NOVICE_MAX_SETS,
  YOUTH_START_MAX_SETS,
  getExperienceBucket,
  getMaxSetsForAge,
  type AgeGroup,
  type Phase,
} from '../convex/intensityScaling'
import type { MovementPattern } from '../convex/movementPatterns'
import { workoutMinutes, type RowKind, type TimedRow } from './workoutMinutes'

/** What an exercise trains, for the balance of a day. Pushes and pulls count in any direction. */
export type Side =
  | 'push'
  | 'pull'
  | Exclude<
      MovementPattern,
      'horizontal_push' | 'vertical_push' | 'horizontal_pull' | 'vertical_pull'
    >

/** An exercise at this athlete's own dose. */
export interface Movement extends TimedRow {
  slug: string
  name: string
  side: Side
  /** Near-copies share a family: every plank, every lunge. */
  family: string
  /** Heavy and explosive lifts, which rest two minutes or more. */
  longRest: boolean
}

/** One row of the plan. Its id is the plan's own exercise, whatever is done in its place. */
export interface PlanRow extends Movement {
  id: string
  /** The warm-up phase. Warm-up drills only. */
  drill?: string
}

/** A row the athlete added. It holds its own numbers. */
export interface AddedRow extends Movement {
  id: string
}

export interface FitAthlete {
  ageGroup: AgeGroup
  yearsOfExperience: number
  phase: Phase
  /** The week of the block, 1 to 4. The fourth is the easy one. */
  week: number | undefined
  /** The last week before a date the plan peaks for. */
  easeOff?: boolean
}

/** The hand-set values a fit works around. */
export interface HeldValues {
  rows: Readonly<Record<string, { sets?: number; restSeconds?: number; removed?: true }>>
  added: readonly AddedRow[]
}

export type FittedRow = PlanRow & {
  /** `dial`: added to fill the time. `hand`: the athlete added it. */
  from: 'plan' | 'hand' | 'dial'
  plannedSets: number
  plannedRestSeconds: number
}

const EASY_WEEK = 4
/** Waiting for Greg: how much a longer workout may add. */
const EXTRA = { setsPerLift: 1, shareOfDay: 0.25, longRestSeconds: 180 } as const
const ADDED = { mostSets: 3, leastSets: 2, restStep: 15, restSteps: 2 } as const
/** Push and pull stay this many sets apart at most, unless the plan is further apart. */
const MOST_APART = 3

const SHORT_WARMUP = [
  'mobility',
  'core_isometric',
  'walking_drills',
  'movement_prep',
  'power_primer',
]
const TINY_WARMUP = ['mobility', 'movement_prep', 'power_primer']

const TRAINING: readonly RowKind[] = ['lift', 'core', 'conditioning']
export const isTraining = (row: { kind: RowKind }) => TRAINING.includes(row.kind)

export const addedId = (slug: string) => `added:${slug}`

export const isTeen = (athlete: FitAthlete) => athlete.ageGroup === '14-17'
export const isFirstYear = (athlete: FitAthlete) =>
  getExperienceBucket(athlete.yearsOfExperience) === '0-1'
export const isEasy = (athlete: FitAthlete) => athlete.week === EASY_WEEK

/** Most sets of one exercise. */
export function mostSets(athlete: FitAthlete): number {
  if (!isFirstYear(athlete)) return getMaxSetsForAge(athlete.ageGroup)
  return isTeen(athlete) && athlete.phase === 'GPP' ? YOUTH_START_MAX_SETS : NOVICE_MAX_SETS
}

export function trainingSets(rows: readonly { kind: RowKind; sets: number }[]): number {
  return rows.reduce((sum, row) => sum + (isTraining(row) ? row.sets : 0), 0)
}

/** Most sets in one day: a quarter more than the plan, or the plan's own in the easy week. */
export function mostSetsInDay(plan: readonly PlanRow[], athlete: FitAthlete): number {
  return Math.ceil(trainingSets(plan) * (1 + (isEasy(athlete) ? 0 : EXTRA.shareOfDay)))
}

/** Sets this day can still take. Only 14–17 have a hard limit. */
export function roomInDay(
  plan: readonly PlanRow[],
  rows: readonly { kind: RowKind; sets: number }[],
  athlete: FitAthlete
): number {
  return isTeen(athlete) ? mostSetsInDay(plan, athlete) - trainingSets(rows) : Infinity
}

const pushOverPull = (rows: readonly { side: Side; sets: number }[]) =>
  rows.reduce(
    (sum, row) => sum + (row.side === 'push' ? row.sets : row.side === 'pull' ? -row.sets : 0),
    0
  )

/** Where the exercises that aren't a cooldown end. */
export function beforeCooldown(rows: readonly { kind: RowKind }[]): number {
  const cooldown = rows.findIndex((row) => row.kind === 'cooldown')
  return cooldown < 0 ? rows.length : cooldown
}

export function fitWorkout(
  plan: readonly PlanRow[],
  target: number,
  athlete: FitAthlete,
  held: HeldValues,
  /** What may be added, most used first. */
  choices: readonly Movement[]
): FittedRow[] {
  const rows: FittedRow[] = [
    ...plan.map((row): FittedRow => {
      const mine = held.rows[row.id]
      return {
        ...row,
        from: 'plan',
        plannedSets: row.sets,
        plannedRestSeconds: row.restSeconds,
        sets: mine?.removed ? 0 : (mine?.sets ?? row.sets),
        restSeconds: mine?.restSeconds ?? row.restSeconds,
      }
    }),
    ...held.added.map((row): FittedRow => ({
      ...row,
      from: 'hand',
      plannedSets: row.sets,
      plannedRestSeconds: row.restSeconds,
    })),
  ]

  const isFree = (row: FittedRow) =>
    row.from === 'plan' && !held.rows[row.id]?.removed && held.rows[row.id]?.sets === undefined
  const free = rows.filter((row) => isTraining(row) && isFree(row))
  const lifts = free.filter((row) => row.kind === 'lift')
  const first = lifts.at(0)
  const others = lifts.filter((row) => row.side !== first?.side)
  const partner = others.find((row) => row.buildUp) ?? others.at(0)
  const small = lifts.filter((row) => row !== first && row !== partner)
  const core = free.filter((row) => row.kind === 'core')
  const conditioning = free.filter((row) => row.kind === 'conditioning')

  const total = () => workoutMinutes(rows)
  const gap = () => pushOverPull(rows)
  const heavierSide = () => (gap() > 0 ? 'push' : gap() < 0 ? 'pull' : null)
  const isLate = () => total() > target + 1
  // Hand-set rows can fill a teen's day. Then the untouched lifts give way.
  const isOverDay = () => isTeen(athlete) && roomInDay(plan, rows, athlete) < 0

  // An athlete who takes out their only pull chose that. The fit evens out its own cuts only
  const apartAllowed = Math.max(mostApart(plan), Math.abs(gap()))
  /** How far down the list of cuts each row was cut, to give back the last cut first. */
  const cutAt = new Map<FittedRow, number>()
  takeAway()
  giveBack()
  balance()
  const isWhole = rows.every((row) => !isFree(row) || row.sets === row.plannedSets)
  if (isWhole && !isEasy(athlete) && !athlete.easeOff && fillLifts()) {
    addExercises()
  }
  return rows

  // ── Short on time ────────────────────────────────────────────────────────

  function takeAway() {
    const preferHeavier = (list: FittedRow[]) =>
      list.find((row) => row.side === heavierSide()) ?? list.at(0)
    const shave = (list: FittedRow[], floor: number) => () => {
      const above = [...list].reverse().filter((row) => row.sets > floor)
      const most = Math.max(...above.map((row) => row.sets))
      const row = preferHeavier(above.filter((candidate) => candidate.sets === most))
      if (row) row.sets--
      return !!row
    }
    const drop = (list: FittedRow[]) => () => {
      const row = preferHeavier([...list].reverse().filter((candidate) => candidate.sets > 0))
      if (row) row.sets = 0
      return !!row
    }
    const shortenWarmup = (keep: readonly string[]) => {
      let done = false
      return () => {
        if (done) return false
        done = true
        const seen = new Set<string | undefined>()
        for (const row of rows) {
          if (row.kind !== 'warmup' || !isFree(row)) continue
          // The first drill of each phase that stays
          row.sets = keep.includes(row.drill ?? '') && !seen.has(row.drill) ? row.plannedSets : 0
          seen.add(row.drill)
        }
        return true
      }
    }
    const only = (row: FittedRow | undefined) => (row ? [row] : [])
    const cooldown = rows.filter((row) => row.kind === 'cooldown' && isFree(row))

    // `freesSets`: warm-up and cooldown cuts save time, not training sets
    const cuts: { cut: () => boolean; freesSets: boolean }[] = [
      { cut: shave([...small, ...core, ...conditioning], 2), freesSets: true },
      { cut: drop(core.slice(1)), freesSets: true },
      { cut: drop(conditioning.slice(1)), freesSets: true },
      { cut: shortenWarmup(SHORT_WARMUP), freesSets: false },
      { cut: drop(small.slice(1)), freesSets: true },
      { cut: shave([...only(first), ...only(partner)], 3), freesSets: true },
      { cut: drop(core), freesSets: true },
      { cut: drop(small), freesSets: true },
      { cut: drop(conditioning), freesSets: true },
      { cut: shave(only(partner), 2), freesSets: true },
      { cut: drop(cooldown), freesSets: false },
      { cut: shortenWarmup(TINY_WARMUP), freesSets: false },
      { cut: shave(only(first), 2), freesSets: true },
      { cut: drop(only(partner)), freesSets: true },
    ]
    cuts.forEach(({ cut, freesSets }, step) => {
      const needsCut = () => isLate() || (freesSets && isOverDay())
      while (needsCut()) {
        const before = rows.map((row) => row.sets)
        if (!cut()) return
        rows.forEach((row, i) => {
          if (row.sets < before[i]) cutAt.set(row, step)
        })
      }
    })
    const canTrimFirst = () => isOverDay() && first !== undefined && first.sets > 1
    while (canTrimFirst()) first!.sets--
  }

  /** Cuts are big steps, so what still fits comes back, without going past the time. */
  function giveBack() {
    const lastCutFirst = [...cutAt].sort(([, a], [, b]) => b - a)
    for (const [row] of lastCutFirst) {
      while (row.sets < row.plannedSets) {
        const before = row.sets
        const apart = Math.abs(gap())
        row.sets = before ? before + 1 : Math.min(2, row.plannedSets)
        const tooFar = Math.abs(gap()) > Math.max(MOST_APART, apart)
        if (total() >= target + 0.5 || isOverDay() || tooFar) {
          row.sets = before
          break
        }
      }
    }
  }

  function balance() {
    while (Math.abs(gap()) > apartAllowed) {
      const row = [...lifts]
        .reverse()
        .find((lift) => lift.side === heavierSide() && lift.sets > (lift === first ? 2 : 0))
      if (!row) return
      row.sets--
    }
  }

  // ── Time left ────────────────────────────────────────────────────────────

  /** One more set per lift, then longer rest on the heavy ones. True when nothing more fits a longer time. */
  function fillLifts(): boolean {
    const apart = Math.max(1, Math.abs(gap()))
    const cap = mostSets(athlete)
    let waiting = false // something needs more time than there is
    const plannedSets = free.reduce((sum, row) => sum + row.plannedSets, 0)
    let left = Math.min(
      mostSetsInDay(plan, athlete) - trainingSets(rows),
      Math.floor(EXTRA.shareOfDay * plannedSets)
    )
    for (const row of [first, partner, ...small]) {
      if (!row || left < 1 || row.sets + 1 > cap) continue
      if (row.sets >= row.plannedSets + EXTRA.setsPerLift) continue
      row.sets++
      const late = total() > target
      if (late || Math.abs(gap()) > apart) {
        row.sets--
        waiting ||= late
      } else left--
    }
    if (!isFirstYear(athlete)) {
      for (const row of free) {
        if (!row.buildUp || held.rows[row.id]?.restSeconds !== undefined) continue
        if (row.restSeconds >= EXTRA.longRestSeconds) continue
        const before = row.restSeconds
        row.restSeconds = EXTRA.longRestSeconds
        if (total() > target) {
          row.restSeconds = before
          waiting = true
        }
      }
    }
    return !waiting
  }

  /**
   * The same exercises in the same order every time: only what this day already
   * trains, plus core. The side with the fewest sets goes next, pull before
   * push on a tie. The order never depends on the time, so more time adds to
   * the end and less time takes the last one away first.
   */
  function addExercises() {
    const here = new Set([
      ...plan.filter((row) => row.kind !== 'warmup').flatMap((row) => [row.id, row.slug]),
      ...held.added.map((row) => row.slug),
    ])
    const open = choices.filter((c) => !c.buildUp && !c.longRest && !here.has(c.slug))
    const trained = plan.filter(isTraining).map((row) => row.side)
    const pullFirst: Side[] = trained.includes('pull') ? ['pull'] : []
    const sides = [...new Set<Side>([...pullFirst, ...trained, 'core'])]
    const setsOf = new Map(sides.map((side) => [side, 0]))
    const families = new Set<string>()
    for (const row of rows) {
      if (!row.sets) continue
      families.add(row.family)
      if (setsOf.has(row.side)) setsOf.set(row.side, setsOf.get(row.side)! + row.sets)
    }

    const cap = Math.min(ADDED.mostSets, mostSets(athlete))
    const apart = mostApart(plan)
    const at = beforeCooldown(rows)
    const picks: FittedRow[] = []
    const time = () => workoutMinutes(rows) + workoutMinutes(picks)
    let room = roomInDay(plan, rows, athlete)
    const lean = (side: Side, sets: number) =>
      Math.abs(
        (setsOf.get('push') ?? 0) -
          (setsOf.get('pull') ?? 0) +
          (side === 'push' ? sets : side === 'pull' ? -sets : 0)
      )

    function pickNext(): FittedRow | undefined {
      const fewestFirst = [...sides].sort((a, b) => setsOf.get(a)! - setsOf.get(b)!)
      for (const side of fewestFirst) {
        const left = open.filter((c) => c.side === side && !picks.some((p) => p.slug === c.slug))
        const choice = left.find((c) => !families.has(c.family)) ?? left.at(0)
        if (!choice) continue
        const sets = Math.min(choice.sets, cap, room)
        const tipsBalance =
          (side === 'push' || side === 'pull') && lean(side, sets) > Math.max(apart, lean(side, 0))
        if (sets < 1 || tipsBalance) continue
        return {
          ...choice,
          id: addedId(choice.slug),
          from: 'dial',
          sets,
          plannedSets: sets,
          plannedRestSeconds: choice.restSeconds,
        }
      }
    }

    while (time() < target - 1) {
      const next = pickNext()
      if (!next) break
      picks.push(next)
      room -= next.sets
      setsOf.set(next.side, setsOf.get(next.side)! + next.sets)
      families.add(next.family)
    }

    // Exercises come in big steps, so single sets come off, the last one first
    for (const pick of [...picks].reverse()) {
      while (time() > target + 0.5 && pick.sets > ADDED.leastSets) pick.sets--
    }
    if (time() > target + 1) {
      // The last one is still too much. Without it, the others get their sets back
      picks.pop()
      for (const pick of picks) {
        const most = Math.min(cap, open.find((c) => c.slug === pick.slug)!.sets)
        while (pick.sets < most) {
          pick.sets++
          if (time() > target + 0.5) {
            pick.sets--
            break
          }
        }
      }
    }
    // Under a set's worth is left: a little more rest on the added exercises
    if (target - time() < 2) {
      for (let step = 0; step < ADDED.restSteps; step++) {
        for (const pick of [...picks].reverse()) {
          if (target - time() > 0.5 && pick.sets > 1) pick.restSeconds += ADDED.restStep
        }
      }
    }
    for (const pick of picks) {
      pick.plannedSets = pick.sets
      pick.plannedRestSeconds = pick.restSeconds
    }
    rows.splice(at, 0, ...picks)
  }
}

function mostApart(plan: readonly PlanRow[]): number {
  return Math.max(MOST_APART, Math.abs(pushOverPull(plan)))
}
