/**
 * The drawn pitch, court or rink an athlete taps to say what they play (#499):
 * which part of the sport's board shows, the zone of each position in
 * `lib/positions`, and which zone a tap lands in. Board units throughout
 * (`BOARD_VIEWBOX`, 340 by 700). Pure, so it is tested without React Native.
 *
 * A sport with a question and no field here (cheerleading, martial arts,
 * swimming, weightlifting) has nowhere to stand, so it shows words instead.
 */
import { positionQuestion, type PositionSport } from './positions'
import { boardGeometry, boundsOf, flatten, type Box, type Pt } from './sportBoards'

/** x, y, width and height. */
export type Crop = readonly [x: number, y: number, w: number, h: number]

interface ZoneSpec {
  /** Where its name sits. */
  at: readonly [x: number, y: number]
  d: string
  /** Narrows `d`, for a zone that is a slice of a rounder shape. */
  within?: string
  /** The zones cut out of it: they have names of their own. */
  hole?: string
  /** A small zone keeps the sport's mark over its name. */
  stack?: boolean
}

interface FieldSpec {
  box: Crop
  /** The part a short screen shows. */
  low?: Crop
  /** The edge where the drawing goes on past the picture. Without `always`, only on `low`. */
  fade?: 'top' | 'bottom'
  always?: boolean
  /** Where one position ends and the next begins, when the field has no line there. */
  borders?: string
  /** The board is drawn the other way up, so the batter is at the bottom. */
  turned?: boolean
  /** Names a little smaller than the rest. */
  smallNames?: boolean
  zones: Readonly<Record<string, ZoneSpec>>
}

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`
const band = (top: number, bottom: number, left = 12, right = 328) =>
  `M${left} ${top}H${right}V${bottom}H${left}Z`

const PENALTY_AREA = 'M76.3 566V489.3H263.7V566Z'
const SHOOTING_CIRCLE = 'M75.4 599A84 84 0 0 1 159.5 515H180.5A84 84 0 0 1 264.6 599Z'
const LACROSSE_CREASE = circle(170, 578, 55)
const HOCKEY_CREASE = 'M108 638.8A62 62 0 0 1 232 638.8Z'
const LANE = 'M119.4 64H220.6V184H119.4Z'
const THREE_POINT_ARC = 'M31 64V153.8A150.1 150.1 0 0 0 309 153.8V64Z'
const CRICKET_FIELD = 'M20 240A150 166 0 0 1 320 240A150 166 0 0 1 20 240Z'
const trackOval = (r: number) =>
  `M${170 + r} 300V166A${r} ${r} 0 0 0 ${170 - r} 166V300A${r} ${r} 0 0 0 ${170 + r} 300Z`

/** Football's middle: narrower than the board, so the numbers stay outside. */
const downfield = (top: number, bottom: number) => band(top, bottom, 36.7, 303.3)

/** A pitcher's and a catcher's circle in the diamond, and everyone else's grass around them. */
function diamond(
  mound: { y: number; r: number },
  plate: { y: number; r: number },
  grass: string,
  fielderY: number
) {
  const pitcher = circle(170, mound.y, mound.r)
  const catcher = circle(170, plate.y, plate.r)
  return {
    turned: true,
    borders: pitcher + catcher,
    zones: {
      pitcher: { at: [170, mound.y], d: pitcher, stack: true },
      catcher: { at: [170, plate.y], d: catcher, stack: true },
      fielder: { at: [170, fielderY], d: grass, hole: pitcher + catcher },
    },
  } as const satisfies Partial<FieldSpec>
}

const FIELDS = {
  soccer: {
    box: [8, 60, 324, 524],
    borders: 'M14 242H326M14 402H326',
    zones: {
      striker: { at: [170, 190], d: band(78, 242) },
      midfielder: { at: [170, 322], d: band(242, 402) },
      defender: { at: [170, 440], d: band(402, 566), hole: PENALTY_AREA },
      goalkeeper: { at: [170, 527], d: PENALTY_AREA },
    },
  },
  'field-hockey': {
    box: [8, 62, 324, 546],
    low: [8, 150, 324, 458],
    fade: 'top',
    borders: 'M14 255H326M14 418H326',
    zones: {
      forward: { at: [170, 230], d: band(74, 255) },
      midfielder: { at: [170, 336.6], d: band(255, 418) },
      defender: { at: [170, 443], d: band(418, 599), hole: SHOOTING_CIRCLE },
      goalkeeper: { at: [170, 573], d: SHOOTING_CIRCLE },
    },
  },
  lacrosse: {
    box: [8, 50, 324, 592],
    low: [8, 150, 324, 492],
    fade: 'top',
    borders: LACROSSE_CREASE,
    zones: {
      attacker: { at: [170, 200], d: band(56, 240.3) },
      midfielder: { at: [170, 345.7], d: band(240.3, 451) },
      defender: { at: [170, 484], d: band(451, 635.3), hole: LACROSSE_CREASE },
      goalie: { at: [170, 586], d: LACROSSE_CREASE, stack: true },
    },
  },
  'ice-hockey': {
    box: [28, 150, 284, 530],
    low: [28, 206, 284, 474],
    fade: 'top',
    always: true,
    borders: HOCKEY_CREASE,
    zones: {
      forward: { at: [170, 240], d: band(100, 354, 34, 306) },
      defender: {
        at: [170, 480],
        d: 'M34 354H306V584.4A89.6 89.6 0 0 1 216.4 674H123.6A89.6 89.6 0 0 1 34 584.4Z',
        hole: HOCKEY_CREASE,
      },
      goalie: { at: [170, 611], d: HOCKEY_CREASE, stack: true },
    },
  },
  basketball: {
    box: [8, 58, 324, 310],
    zones: {
      center: { at: [170, 150], d: LANE, stack: true },
      forward: { at: [170, 214], d: THREE_POINT_ARC, hole: LANE },
      guard: { at: [170, 290], d: band(64, 361), hole: THREE_POINT_ARC },
    },
  },
  football: {
    box: [30, 204, 280, 404],
    low: [30, 229, 280, 279],
    zones: {
      linebacker: { at: [170, 256], d: downfield(206, 306) },
      lineman: { at: [170, 343.5], d: downfield(306, 381) },
      quarterback: { at: [170, 418.5], d: downfield(381, 456) },
      'backs-receivers': { at: [170, 531], d: downfield(456, 606) },
    },
  },
  volleyball: {
    box: [48, 246, 244, 216],
    borders: 'M190 266V322',
    zones: {
      hitter: { at: [132.7, 293], d: band(261, 324, 75.5, 190) },
      setter: { at: [227.2, 292.5], d: band(261, 324, 190, 264.5) },
      libero: { at: [170, 387], d: band(324, 450, 75.5, 264.5) },
    },
  },
  baseball: {
    box: [12, 99, 316, 352],
    ...diamond({ y: 323.4, r: 38 }, { y: 408, r: 40 }, 'M170 396L324 242Q170 -32 16 242Z', 163),
  },
  softball: {
    box: [24, 137, 292, 313],
    ...diamond({ y: 331.5, r: 35 }, { y: 410, r: 38 }, 'M170 396L310 256Q170 32 30 256Z', 200),
  },
  cricket: {
    box: [16, 68, 308, 346],
    borders: 'M29 186H311M20 246H320',
    zones: {
      wicketkeeper: { at: [170, 133], d: CRICKET_FIELD, within: band(70, 186, 16, 324) },
      batter: { at: [170, 216], d: CRICKET_FIELD, within: band(186, 246, 16, 324) },
      bowler: { at: [170, 335], d: CRICKET_FIELD, within: band(246, 410, 16, 324) },
    },
  },
  rugby: {
    box: [8, 150, 324, 452],
    low: [8, 190, 324, 370],
    fade: 'top',
    always: true,
    zones: {
      forward: { at: [170, 255], d: band(200.4, 372) },
      back: { at: [170, 484], d: band(372, 552.6) },
    },
  },
  'track-sprints-jumps': {
    box: [60, 56, 220, 354],
    low: [60, 56, 220, 250],
    fade: 'bottom',
    smallNames: true,
    zones: {
      sprints: { at: [170, 85], d: trackOval(102), hole: trackOval(60) },
      jumps: { at: [170, 205], d: trackOval(60) },
    },
  },
} as const satisfies Partial<Record<PositionSport, FieldSpec>>

/** Football's zones on a short screen: evened out, so four names fit. */
const FOOTBALL_LOW: Readonly<Record<string, readonly [top: number, bottom: number]>> = {
  linebacker: [231, 306],
  lineman: [306, 356],
  quarterback: [356, 406],
  'backs-receivers': [406, 506],
}

export interface PositionZone extends ZoneSpec {
  id: string
  bounds: Box
  /**
   * The control for it: the most of its box that is centred on its name. A
   * screen reader presses a control's middle, and the middle of a zone's whole
   * box can lie in the zone it surrounds.
   */
  control: Box
}

export interface PositionField {
  crop: Crop
  fade?: 'top' | 'bottom'
  borders?: string
  turned: boolean
  smallNames: boolean
  /** In the question's order. */
  zones: readonly PositionZone[]
  lines: readonly {
    id: string
    d: string
    opacity: number
    width: number
    dash?: readonly number[]
  }[]
}

const points = new Map<string, Pt[][]>()
function shape(d: string): Pt[][] {
  let polygons = points.get(d)
  if (!polygons) {
    polygons = flatten(d).map((part) => part.pts)
    points.set(d, polygons)
  }
  return polygons
}

function inside(d: string, { x, y }: Pt): boolean {
  return shape(d).some((polygon) => {
    let within = false
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [a, b] = [polygon[i], polygon[j]]
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) within = !within
    }
    return within
  })
}

function overlap(a: Box, b: Box): Box {
  return {
    x0: Math.max(a.x0, b.x0),
    y0: Math.max(a.y0, b.y0),
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
  }
}

/** The field for a sport, or null for a sport that shows words. `short`: there is little room. */
export function positionField(sport: string, short: boolean): PositionField | null {
  const question = positionQuestion(sport)
  if (!question || !Object.hasOwn(FIELDS, sport)) return null
  const spec: FieldSpec = FIELDS[sport as keyof typeof FIELDS]
  const crop = (short && spec.low) || spec.box
  const [x, y, w, h] = crop
  const shown: Box = { x0: x, y0: y, x1: x + w, y1: y + h }
  const football = sport === 'football'
  const zones = question.choices.map(({ id }) => {
    let zone = spec.zones[id]
    if (football && short) {
      const [top, bottom] = FOOTBALL_LOW[id]
      zone = { ...zone, d: downfield(top, bottom), at: [170, (top + bottom) / 2] }
    }
    let bounds = overlap(boundsOf(shape(zone.d).flat()), shown)
    if (zone.within) bounds = overlap(bounds, boundsOf(shape(zone.within).flat()))
    const [cx, cy] = zone.at
    const halfW = Math.min(cx - bounds.x0, bounds.x1 - cx)
    const halfH = Math.min(cy - bounds.y0, bounds.y1 - cy)
    const control = { x0: cx - halfW, y0: cy - halfH, x1: cx + halfW, y1: cy + halfH }
    return { ...zone, id, bounds, control }
  })
  // Football's yard lines run through every name, so they step back and the zones get edges.
  const edges = football
    ? zones.map(({ id, d }) => ({ id: `edge-${id}`, d, opacity: 0.72, width: 1.6 }))
    : []
  return {
    crop,
    fade: spec.always || crop === spec.low ? spec.fade : undefined,
    borders: spec.borders,
    turned: spec.turned ?? false,
    smallNames: spec.smallNames ?? false,
    zones,
    lines: [
      ...boardGeometry(sport, 'program').field.map(({ id, d, opacity, width, dash }) => {
        const box = football ? boundsOf(shape(d).flat()) : null
        const yardLine = box !== null && box.x1 - box.x0 > 200
        return { id, d, opacity: yardLine ? opacity * 0.4 : opacity, width, dash }
      }),
      ...edges,
    ],
  }
}

/** The zone at a point, or null for the grass between them. A zone inside another comes first. */
export function zoneAt(field: PositionField, point: Pt): string | null {
  const hits = field.zones.filter(
    (zone) =>
      inside(zone.d, point) &&
      (!zone.within || inside(zone.within, point)) &&
      !(zone.hole && inside(zone.hole, point))
  )
  return hits[0]?.id ?? null
}
