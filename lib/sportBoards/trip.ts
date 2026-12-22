import { MOTION } from '../motion'
import type { YearsChoice } from '../firstRun'
import { resolveSportSlug, type Sport, type SportSlug } from '../sportTokens'
import { boardAccessibilityLabel, boardSpecFor } from './index'
import { buildBoard, dayTickArcs, dayTickPoints, DAY_ORDER, routeLegs } from './build'
import type { BallProp, BoardGeometry, LabelNode, Pt, StrokeNode } from './types'

/**
 * The First Run trip: one drawing the coach keeps adding to. Where the pen
 * and the athlete are is a distance in legs (0 the start, 1 the end of leg 1,
 * 3 the end of the route), so any answer can move them on or back from where
 * they are. Nothing is redrawn between steps.
 */
export type TripStep = 1 | 2 | 3 | 4 | 5 | 6

export interface TripAnswers {
  step: TripStep
  /** The date the athlete chose, `null` for no set season, undefined before an answer. */
  seasonStart?: string | null
  /** Years in the chosen sport. The strength answer doesn't move the athlete. */
  years?: YearsChoice | null
}

export interface TripTarget {
  /** How much of the route is drawn, in legs. */
  pen: number
  /** Where the athlete stands, in legs. Past 3 is the run-out after a finish line. */
  runner: number
  /** The chosen days are stamped on the route. */
  days: boolean
  /** The play has run: phase words show. */
  finished: boolean
  /** There is a first game to finish at. */
  scores: boolean
}

/** The athlete's place on the last leg for each answer. Never the finish itself. */
const YEARS_ALONG: Readonly<Record<YearsChoice, number>> = { new: 0.28, '1-2': 0.55, '3+': 0.82 }

/** One leg past the route: where a line-sport athlete slows down after the finish. */
export const TRIP_RUN_OUT = 4

export function tripTarget(sport: Sport | string, answers: TripAnswers): TripTarget {
  const { step, seasonStart, years } = answers
  const hasDate = typeof seasonStart === 'string'
  const base = { days: step >= 3, finished: false, scores: hasDate }
  if (step === 1) return { ...base, pen: 0, runner: 0 }
  if (step === 2) return { ...base, pen: hasDate ? 1 : 0, runner: hasDate ? 1 : 0 }
  if (step === 3 || step === 4) return { ...base, pen: 2, runner: 2 }
  if (step === 5) return { ...base, pen: 3, runner: 2 + (years ? YEARS_ALONG[years] : 0) }
  const runsOut = hasDate && boardSpecFor(sport).runOut !== undefined
  return { ...base, pen: 3, runner: runsOut ? TRIP_RUN_OUT : 3, finished: true }
}

/** Time for a move: the pen's pace going on, a quick wipe going back. */
export function tripMoveMs(from: number, to: number): number {
  const legs = Math.abs(to - from)
  if (legs < 0.001) return 0
  if (to < from) return MOTION.instrumentMs + 60
  if (legs <= 1) return Math.round(260 + (MOTION.drawOnMs - 260) * legs)
  return Math.round(MOTION.drawOnMs * (1 + (legs - 1) * MOTION.drawStagger))
}

export interface TripGeometry {
  sport: SportSlug
  /** The field, with its draw-on timings. */
  base: BoardGeometry
  legs: StrokeNode[]
  /** The arrow or screen at the end of each leg. */
  ends: StrokeNode[]
  /** A cross for every weekday, where on the route it sits, in legs, and its point on the board. */
  days: { day: number; at: number; pt: Pt; node: StrokeNode }[]
  shot: StrokeNode | null
  phases: LabelNode[]
  finish: LabelNode
  /** Evenly spaced points for each leg, then the run-out when there is one. */
  paths: Pt[][]
  athleteR: number
  ball: { prop: BallProp; rest: Pt; restScale: number } | null
}

const PATH_POINTS = 40

const cache = new Map<SportSlug, TripGeometry>()

export function tripGeometry(sport: Sport | string | null | undefined): TripGeometry {
  const slug = resolveSportSlug(sport)
  const hit = cache.get(slug)
  if (hit) return hit
  const spec = boardSpecFor(slug)
  const base = buildBoard(spec, 'stage1')
  const played = buildBoard(spec, 'reveal', { dayMarks: DAY_ORDER })
  const route = routeLegs(spec)

  const arcs = dayTickArcs(route)
  const points = dayTickPoints(route)
  const days = DAY_ORDER.map((day, i) => ({
    day,
    at: arcs[i] <= route[0].L ? arcs[i] / route[0].L : 1 + (arcs[i] - route[0].L) / route[1].L,
    pt: { x: points[i].x, y: points[i].y },
    node: played.marks.find((m) => m.id === `day-${day}`)!,
  }))

  const paths = route.map((leg) =>
    Array.from({ length: PATH_POINTS + 1 }, (_, i) => {
      const s = (leg.L * i) / PATH_POINTS
      const at = leg.pts.findIndex((p) => p.s >= s - 1e-6)
      const b = leg.pts[at < 0 ? leg.pts.length - 1 : at]
      const a = leg.pts[Math.max(0, (at < 0 ? leg.pts.length : at) - 1)]
      const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 1
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    })
  )
  if (spec.runOut) paths.push([paths[2][PATH_POINTS], spec.runOut])

  const geometry: TripGeometry = {
    sport: slug,
    base,
    legs: played.route,
    ends: played.marks.filter((m) => m.id.startsWith('end-')),
    days,
    shot: played.marks.find((m) => m.id === 'shot') ?? null,
    phases: played.labels.filter((l) => l.id.startsWith('phase-')),
    finish: played.labels.find((l) => l.id === 'finish-label')!,
    paths,
    athleteR: base.athlete.r,
    ball:
      played.ball && spec.ballProp
        ? {
            prop: spec.ballProp,
            rest: { x: played.ball.x, y: played.ball.y },
            restScale: played.ball.scale,
          }
        : null,
  }
  cache.set(slug, geometry)
  return geometry
}

/** The point at a distance in legs. Runs on the UI thread. */
export function tripPointAt(paths: readonly (readonly Pt[])[], legs: number): Pt {
  'worklet'
  const u = Math.min(paths.length, Math.max(0, legs))
  const i = Math.min(paths.length - 1, Math.floor(u))
  const path = paths[i]
  const f = (u - i) * (path.length - 1)
  const a = Math.min(path.length - 1, Math.floor(f))
  const b = Math.min(path.length - 1, a + 1)
  const t = f - a
  return { x: path[a].x + (path[b].x - path[a].x) * t, y: path[a].y + (path[b].y - path[a].y) * t }
}

/** The one plain sentence the board reads aloud for where the trip is. */
export function tripLabel(sport: Sport | string, trip: TripTarget): string {
  const name = boardSpecFor(sport).name
  if (trip.finished) {
    return trip.scores
      ? `${name} play finished at your ${boardSpecFor(sport).firstEvent.toLowerCase()}.`
      : `${name} play finished.`
  }
  if (trip.pen === 0) return boardAccessibilityLabel(sport, 'stage1')
  if (trip.pen === 1) return boardAccessibilityLabel(sport, 'stage2')
  if (trip.pen === 2) return boardAccessibilityLabel(sport, 'stage3')
  return `${name} play drawn to the end, with you on the last part of the route.`
}
