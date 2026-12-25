/**
 * Rig constants. Layout numbers come from CONTRACT.md; body numbers come from the approved
 * build script (`exp_3d/scripts/build_scene.py`, BUILD 'r5'). Do not change any number here
 * without changing the approved character.
 */

// ---------------------------------------------------------------- packed layout (vec4 indices)
export const V4_HEADER = 40
export const N_PRIM = 40
export const V4_PRIM = 8
export const N_CHAIN = 32
export const V4_CHAIN = 5
export const N_FCONE = 30
export const V4_FCONE = 3
export const OFF_PRIM = V4_HEADER
export const OFF_CHAIN = OFF_PRIM + N_PRIM * V4_PRIM // 360
export const OFF_FCONE = OFF_CHAIN + N_CHAIN * V4_CHAIN // 520
export const V4_BASE = OFF_FCONE + N_FCONE * V4_FCONE // 610 (v2 prefix, invariant)
/** Trailing v3 multi-prop / environment slots (10 vec4 after fcones). */
export const V4_PROP2 = V4_BASE // 610..613: world -> prop2 inverse 4x4 rows
export const V4_ENV = V4_BASE + 4 // 614..617: world -> env inverse 4x4 rows
export const V4_ENV_DIMS = V4_BASE + 8 // 618: env analytic dimensions
export const V4_PROP_META = V4_BASE + 9 // 619: (prop2Kind, envKind, 0, 0)
export const V4_TOTAL = V4_BASE + 10 // 620

// Header slots the renderer and the figure player also read (vec4 index).
export const V4_COUNTS = 3
export const V4_HEAD = 30
export const V4_PROP = 34
/** First reserved slot. The figure player writes the ground line's span here (x = start, y = end, metres along camera right). */
export const V4_GROUND = 38

// The kettlebell in its bind pose, metres: the bell is a sphere about (0, 0, KETTLEBELL_BELL_Z).
export const KETTLEBELL_BELL_Z = 0.083
export const KETTLEBELL_BELL_R = 0.091
/** Further than this from the bell's centre is handle (the build script's material split). */
export const KETTLEBELL_HANDLE_FROM = 0.095

/**
 * The barbell in its bind pose, metres. The build script draws it as three cylinders with
 * rounded edges about the bar's centre line, the same on both sides of the middle. The centre
 * and axis are fitted to the script's own grid (they reproduce it to 0.03 mm).
 */
export const BARBELL_CENTRE = [-0.0001, 0, 0.20195] as const
/** Unit vector along the bar: (1, 0, 0.0012) normalised. */
export const BARBELL_AXIS = [0.99999928, 0, 0.00119999914] as const
/** Each part: radius, where it starts and ends along the bar from the middle, edge rounding. */
export const BARBELL_PARTS = {
  shaft: { r: 0.0135, from: 0, to: 0.558, bevel: 0.002 },
  sleeve: { r: 0.025, from: 0.545, to: 0.812, bevel: 0.004 },
  plate: { r: 0.155, from: 0.558, to: 0.668, bevel: 0.01 },
} as const
/** Further than this from the bar's line is plate (the build script's material split). */
export const BARBELL_PLATE_FROM = 0.03

/** Groups, in the script's blend order. */
export const GROUP = { torso: 0, arm_l: 1, leg_l: 2, arm_r: 3, leg_r: 4 } as const
/** Part kinds. `trainer` is the cross-trainer shoe, one part per foot (`trainer_dist` in the march shader). */
export const KIND = { cone: 0, ell: 1, chain: 2, trainer: 3 } as const
/** Tags; anything else (forearm, hand) is 0, skin. The upper arms carry a tag so a short sleeve can cover part of them. */
export const TAG = {
  skin: 0,
  pelvis: 1,
  chest: 2,
  neck: 3,
  shoulder: 4,
  thigh_l: 5,
  thigh_r: 6,
  calf_l: 7,
  calf_r: 8,
  shoe_l: 9,
  shoe_r: 10,
  sole_l: 11,
  sole_r: 12,
  tongue_l: 13,
  tongue_r: 14,
  upperarm_l: 15,
  upperarm_r: 16,
} as const
export const PROP_KIND_ID = {
  kettlebell: 1,
  barbell: 2,
  dumbbell: 3,
  medball: 4,
  trapbar: 5,
  dowel: 6,
  cable_bar: 7,
  basketball: 8,
  rower_handle: 9,
  rower_seat: 10,
  ski_handle: 11,
  air_bike_arm: 12,
  rope: 13,
  d_handle: 14,
  row_handle: 15,
  pull_bar: 16,
  band: 17,
  taut_band: 18,
  knee_band: 19,
  chest_band: 20,
  foot_band: 21,
  weight_plate: 22,
  // Sport gear never goes in a motion file, so its numbers stay clear of the ones that do.
  soccer_ball: 101,
  volleyball: 102,
  pickleball_paddle: 103,
  pickleball: 104,
  tennis_racquet: 105,
  tennis_ball: 106,
  badminton_racquet: 107,
  shuttle: 108,
  baseball_bat: 109,
  baseball: 110,
  softball_bat: 111,
  softball: 112,
  football: 113,
  // The six stick-and-ball sports of this wave take 114 to 120.
  pom_pom: 121,
  splash: 122,
  rugby_ball: 123,
  disc: 124,
} as const

/** Unweighted PVC dowel / taut band shaft (metres, centered at origin along local X). */
export const DOWEL_HALF_LEN = 0.68
export const DOWEL_RADIUS = 0.014

export const ENV_KIND_ID = {
  bench: 1,
  box: 2,
  highbar: 3,
  lowbar: 4,
  dipbars: 5,
  incline_bench: 6,
  foam_roller: 7,
  stability_ball: 8,
  wall: 9,
  lat_machine: 10,
  hoop: 11,
  rower: 12,
  ski_erg: 13,
  air_bike: 14,
  sled: 15,
  tank: 16,
  cable_station: 17,
  band_post: 18,
  ankle_bar: 19,
  // Sport gear never goes in a motion file, so its numbers stay clear of the ones that do.
  soccer_goal: 101,
  volleyball_net: 102,
  pickleball_net: 103,
  tennis_net: 104,
  badminton_net: 105,
  home_plate: 106,
  end_zone: 107,
  loaded_bar: 109,
  starting_blocks: 110,
  grass_course: 121,
  dojo_mat: 122,
  wrestling_mat: 123,
  panel_mat: 124,
  swim_block: 126,
  try_line: 127,
  disc_field: 128,
} as const

/**
 * Lat pulldown bar on its cable (metres, centred at the origin, bar along local X, cable up local
 * Z). The straight middle ends at CABLE_BAR_BEND and the ends angle down to CABLE_BAR_HALF_LEN.
 */
export const CABLE_BAR_BEND = 0.42
export const CABLE_BAR_HALF_LEN = 0.6
export const CABLE_BAR_DROP = 0.07
export const CABLE_BAR_RADIUS = 0.014
export const CABLE_RADIUS = 0.0065

/**
 * Lat pulldown machine, in its own frame: origin on the floor under the pulley, athlete facing
 * -Y. envDims = [seat top, thigh pad centre height, pulley height, roller distance forward
 * of the pulley]. adapt-fbx.py places the athlete against this frame.
 */
export const LAT_MACHINE = {
  seatY: 0.13,
  seatHalf: [0.19, 0.19, 0.03],
  padHalfLen: 0.24,
  padR: 0.05,
  towerY: -0.82,
  pulleyR: 0.055,
} as const

/**
 * Cable station, in its own frame: origin on the floor under the pulley, the tower behind it at -Y
 * and the athlete at +Y. envDims = [pulley height, seat top, how far the seat's middle is from the
 * pulley]; a seat top of 0 leaves the seat out.
 */
export const CABLE_STATION = {
  tower: { y: -0.24, top: 2.14, x: 0.17, half: [0.032, 0.042] },
  /** The covered weight stack between the uprights. */
  cover: { half: [0.14, 0.055], from: 0.1, to: 1.5 },
  foot: { half: [0.27, 0.2, 0.022] },
  pulleyR: 0.05,
  /** Thicker than a real cable, so it holds together on a small screen. */
  cableR: 0.009,
  seat: { half: [0.16, 0.3, 0.03], post: 0.2 },
} as const

/**
 * A post with a band looped round it, in its own frame: origin on the floor under the point where
 * the band leaves the post, the post behind it at -Y. envDims = [height of the band].
 */
export const BAND_POST = { top: 2.14, r: 0.032, foot: [0.24, 0.24, 0.02] } as const

/**
 * What the hands hold on a cable, each with its origin in the middle of the grip. Metres.
 * On both props, `rope` and `band` are one end each. On one prop, both fists are stacked on the same
 * end. The grip runs along local X with the free end at +X, the line comes in from +Z, and local Y is
 * the side of the bend. `d_handle` and `pull_bar`
 * have their grip along local X and the cable along +Z. `row_handle` has its two grips along local Z
 * at x = ±gripX and the cable along -Y.
 */
export const CABLE_ROPE = {
  r: 0.0125,
  /** From the middle of the grip to where the rope bends: one fist, or two stacked. */
  grip: 0.05,
  stacked: 0.098,
  /** The radius of the bend. */
  bend: 0.028,
  /** The knob on the free end: how far past the fist its middle is, and its size. */
  knob: { past: 0.024, half: 0.016, r: 0.023 },
  /** Along the rope from the ring to where each side bends into its fist, on average. */
  reach: 0.25,
} as const
export const D_HANDLE = { half: 0.064, r: 0.0155, meet: 0.155, webR: 0.0075 } as const
export const ROW_HANDLE = {
  gripX: 0.068,
  half: 0.062,
  r: 0.0155,
  elbow: 0.075,
  meet: 0.175,
} as const
export const PULL_BAR = { half: 0.29, r: 0.014, grip: [0.13, 0.27] } as const
/**
 * A flat band: half its width and half its thickness. It turns with the hands, so the camera sees
 * its edge too: that is as thick as a cable, or it thins to a hairline on a phone.
 */
export const BAND = { wide: 0.017, thick: 0.009 } as const
/**
 * A loop band held between two fists 0.85 m apart: half its length to the far side of the fists, half
 * its width and thickness, how far the middle gives, and the loop left hanging outside each fist.
 * Straight and without the loops it reads as a stick.
 */
export const TAUT_BAND = {
  half: 0.49,
  wide: 0.019,
  thick: 0.007,
  slack: 0.03,
  loop: { x: 0.486, half: 0.04, long: 0.24, lean: 0.045 },
} as const
/**
 * A padded bar across the backs of the ankles, on two low uprights, so a Nordic curl shows what holds
 * the feet. The uprights' feet run back to a beam on the floor: the rack's, or its own (`ankle_bar`,
 * envDims = [half the beam, how far the pad is in front of it]). `z` is the pad's height, then its half
 * length and radius and the uprights' radius. `rack` is how far it is in front of a rack.
 */
export const ANKLE_BAR = { rack: 0.57, z: 0.158, half: 0.185, r: 0.038, upright: 0.014 } as const
/**
 * A band looped over a bar or under a hand, and round part of the athlete. `knee`: half the loop's
 * width, then where each side lets go of the left thigh, [across, up] from the middle of the strap
 * under the shin: the thigh widens towards the hip and pushes the outer side out. `chest`: half the width,
 * how far the strap stands in front of the middle of the chest, and how far back it leaves the ribs.
 * `foot`: half the shoe's width and height at the arch. `knot`: half the wrap on the bar.
 */
export const BAND_LOOP = {
  knee: {
    half: 0.077,
    inside: [[-0.077, 0.24]],
    outside: [
      [0.092, 0.13],
      [0.124, 0.24],
    ],
  },
  chest: { half: 0.19, front: 0.147, back: 0.05 },
  foot: { half: 0.063, high: 0.0745 },
  knot: 0.022,
} as const

/**
 * Air rower, in its own frame: origin on the floor at mid-length, athlete facing -Y, so the fan is
 * at -Y and the rail runs back to +Y. Sizes start from Gym3D's rower (MIT, THIRD_PARTY_NOTICES.md),
 * simplified. envDims = [seat top, ball of the foot forward of the origin, its height on the plate,
 * its distance from the centre line]; build-machines.py places the athlete against this frame.
 */
export const ROWER = {
  rail: { back: 1.21, front: -0.2, halfWidth: 0.038, top: 0.345, height: 0.105 },
  /** Rail nose, foot of the slope, top of the slope, end of the head beam: [y, z] of its centre line. */
  beam: [
    [-0.12, 0.2925],
    [-0.2, 0.2925],
    [-0.9, 0.61],
    [-1.0, 0.61],
  ],
  beamHalf: [0.045, 0.052],
  tower: { y: -0.745, half: [0.036, 0.034], top: 0.72 },
  /** Where the chain meets the tower, [y, z]. */
  chainExit: [-0.725, 0.645],
  fan: { y: -0.99, z: 0.64, r: 0.241, half: 0.1 },
  frontFoot: { y: -1.1, half: 0.29 },
  rearFoot: { y: 1.15, half: 0.18 },
  /** Heel-to-toe angle of the footplates. The plate stops at the ball: the drawn shoe can't bend. */
  plateAngle: Math.PI / 4,
  plate: { length: 0.225, halfWidth: 0.058, half: 0.011 },
} as const

/** The rower's handle: centred at the origin, bar along local X, chain leaving along local -Y. */
export const ROWER_HANDLE = {
  halfLen: 0.275,
  r: 0.014,
  gripFrom: 0.13,
  /** Where the chain hooks on, forward of the bar. */
  hook: 0.06,
  chainR: 0.0065,
} as const

/**
 * A push sled on two runners, and the tank, the same frame on four wheels. In its own frame: origin
 * on the floor under the plate post, front towards -Y, the two poles at the back. envDims = [each
 * strap handle's distance from the centre line, its height, how far it is in front of the origin,
 * the top of the poles]. The first three are 0 when the athlete pushes the poles and there is no strap.
 */
export const SLED = {
  pole: { x: 0.22, y: 0.3, r: 0.018 },
  /** The strap is clipped to the front crossbar. Points are [y, z]. */
  hook: [-0.34, 0.13],
  /** Each runner from its back end to the tip of its turned-up front. */
  runner: [
    [0.33, 0.026],
    [-0.22, 0.026],
    [-0.29, 0.038],
    [-0.335, 0.07],
    [-0.36, 0.13],
    [-0.365, 0.185],
  ],
  runnerR: 0.026,
  deck: 0.1,
  post: { top: 0.46, r: 0.024 },
  plates: { r: 0.185, thick: 0.052, count: 3 },
} as const
export const TANK = {
  pole: { x: 0.25, y: 0.3, r: 0.018 },
  hook: [-0.36, 0.2],
  wheel: { x: 0.285, y: 0.235, r: 0.125, half: 0.032 },
  deck: 0.215,
  post: { top: 0.5, r: 0.024 },
  plates: { r: 0.16, thick: 0.052, count: 3 },
} as const
/** A handle on the end of the strap: half its length, its radius, and how far ahead its webbing meets. */
export const STRAP = { half: 0.062, r: 0.015, meet: 0.15, webR: 0.007 } as const

/** The rower's sliding seat: origin at the middle of its top surface. */
export const ROWER_SEAT = { half: [0.155, 0.135, 0.022], carriage: [0.05, 0.1] } as const

/**
 * Ski ergometer, in its own frame: origin on the floor under the athlete's hips, athlete facing -Y
 * towards it. Overall sizes follow Concept2's published floor-stand figures (2.16 m tall on a 0.6 by
 * 1.27 m platform); the rest is judged from product photos and simplified. envDims = [pulley height,
 * how far the pulleys are in front of the origin, their distance from the centre line, platform top].
 */
export const SKI_ERG = {
  deck: { back: 0.36, front: -0.91, halfWidth: 0.3 },
  /** Lower post, then two arms that open into a Y up to the pulleys. Halves are [x, y]. */
  mast: { y: -0.83, half: [0.05, 0.075], fork: 1.02 },
  arm: { half: [0.024, 0.062], from: 0.03 },
  top: 2.14,
  /** A drum facing the athlete: two covers with a pale vented band showing between them. */
  fan: { z: 0.33, r: 0.235, back: -0.765, front: -0.635, cover: 0.034, vents: 28 },
  /** A blank screen on a short arm, tipped up to the athlete. Halves are [x, thickness, height]. */
  monitor: { y: -0.69, z: 1, half: [0.085, 0.016, 0.07], tilt: 0.35 },
  pulleyR: 0.034,
  cordR: 0.0055,
  /** The cords' average slope, forward of straight up, from the hands to the pulleys. */
  cordSlope: 0.47,
} as const

/** One ski handle: origin at the middle of the grip, cord leaving along local +Z, foot at the bottom. */
export const SKI_HANDLE = { r: 0.015, top: 0.062, bottom: -0.07, footR: 0.029 } as const

/**
 * Dual-action fan bike, in its own frame: origin on the floor under the crank axle, athlete facing
 * -Y towards the fan. The fan, arm pivots, arm swing and cranks start from Gym3D's model (MIT). The
 * seat is placed for our figure, and the rest is simplified. envDims = [seat height, axle height,
 * crank length, how far each pedal's middle is from the centre line]. Points are [y, z].
 */
export const AIR_BIKE = {
  /** The seat's middle and its narrow nose, each as [y, half length, half width]. */
  seat: { pad: [0.29, 0.1, 0.13], nose: [0.12, 0.09, 0.042], half: 0.032 },
  fan: { y: -0.64, z: 0.52, r: 0.35, half: 0.08, spokes: 16 },
  frontFoot: { y: -0.7, half: 0.29 },
  rearFoot: { y: 0.5, half: 0.27 },
  /** The spine runs from the front foot, under the fan and up to the axle. */
  spine: [
    [-0.7, 0.05],
    [-0.27, 0.05],
    [0.03, 0.27],
  ],
  beamHalf: [0.028, 0.032],
  housing: { r: 0.125, half: 0.06 },
  crank: { x: 0.082, half: [0.006, 0.014] },
  pedal: { r: 0.018, half: 0.052 },
  /** A post on each side of the fan, from the front foot to the arms' pivot and on to the monitor. */
  post: { x: 0.118, half: [0.016, 0.026], bar: [-0.53, 0.93] },
  monitor: { y: -0.5, z: 1.12, half: [0.085, 0.016, 0.07], tilt: 0.55 },
  pivot: [-0.55, 0.493],
} as const

/**
 * One of the bike's arms: origin at its pivot, on the centre line, with the handle fully back. The
 * right arm is the mirror image. The grip points outward. Points are [y, z].
 */
export const AIR_BIKE_ARM = {
  x: 0.24,
  half: [0.018, 0.023],
  bend: [0.3, 0.628],
  grip: { at: [0.31, 0.49, 0.612], half: 0.062, r: 0.0165 },
  hub: { half: 0.028, r: 0.036 },
} as const

/** Measured TricksUp dumbbell bind-pose parameters (metres, handle along X at z=0.0621). */
export const DUMBBELL_CENTRE = [0, 0, 0.0621] as const
export const DUMBBELL_PARTS = {
  handle: { r: 0.017, from: 0, to: 0.075, bevel: 0.002 },
  head: { r: 0.065, from: 0.068, to: 0.169, bevel: 0.008 },
} as const

/** A loose weight plate, centred on its own origin, its faces along ±Y: small enough to carry overhead. */
export const WEIGHT_PLATE = { r: 0.185, half: 0.024, hub: 0.05, hole: 0.026 } as const

/** Measured TricksUp medicine ball bind-pose parameters (metres, sphere resting at z=0). */
export const MEDBALL_CENTRE = [0, 0, 0.125] as const
export const MEDBALL_RADIUS = 0.125

/** Size 7 basketball, centred on its own origin (metres). */
export const BASKETBALL_RADIUS = 0.12

/**
 * Regulation-shaped hoop in the world of `basketball_dunk.wfm` (metres). The dunk's ball passes
 * through the rim centre at 1.50 s. The board's face looks along +Y, toward the run-up.
 */
export const HOOP = {
  rim: [-0.02372, -0.3159, 2.66004],
  rimRadius: 0.225,
  board: { centre: [-0.02372, -0.7109, 3.03504], half: [0.76, 0.02, 0.48] },
  pole: { y: -1.6409, radius: 0.062, top: 2.86004 },
} as const

/** Radii of the payoff sports' balls (metres). `build-sport-payoffs.py` poses them to these. */
export const BALL_RADIUS = {
  soccer_ball: 0.11,
  volleyball: 0.105,
  pickleball: 0.044,
  tennis_ball: 0.04,
  baseball: 0.045,
  softball: 0.056,
  /** Drawn one and a half times its size, or it is a speck on a phone. */
  golf_ball: 0.032,
  cricket_ball: 0.042,
  field_hockey_ball: 0.04,
  puck: 0.05,
  lacrosse_ball: 0.032,
} as const

/**
 * Where each payoff sport's landmark stands in the world of its motion (metres, athlete facing
 * -Y). The nets are shorter than a court's, to fit a phone.
 */
export const VENUE = {
  /** The board to break: its middle and half sizes. The foot gets there at `hit`. */
  dojo_mat: { board: [0.211, -1.18, 1.36], half: [0.011, 0.16, 0.14], hit: 1.14 },
  /** Water: how high it stands, when and where the hands go in, and how big a splash that makes. */
  swim_block: { water: -0.75, entry: 1.62, y: -3.31, size: 0.7 },
  /** Where the line runs across, on the dive's way. */
  try_line: { y: -2.3 },
  disc_field: { y: -1.2 },
  volleyball_net: {
    y: -1.268,
    x: [-1.75, 2.375],
    top: 2.24,
    bottom: 1.24,
    mesh: 0.125,
  },
  badminton_net: {
    y: -1.3,
    x: [-1.75, 1.75],
    top: 1.55,
    bottom: 0.79,
    mesh: 0.095,
  },
  tennis_net: { y: -1.62, x: [-1.9, 1.9], top: 0.95, bottom: 0.02, mesh: 0.1 },
  pickleball_net: {
    y: -1.85,
    x: [-1.8, 1.8],
    top: 0.88,
    bottom: 0.04,
    mesh: 0.09,
  },
  /** The strike goes in under the near top corner, and pushes the net back at `corner` (x, z). */
  soccer_goal: { y: -2.6, x: [-0.4, 1.7], top: 2.15, depth: 0.6, corner: [0.42, 1.8] },
  /** Centre of the plate, under the point where the bat meets the ball. */
  home_plate: { x: -0.48, y: 0.2 },
  /** The goal line the ball is carried over. */
  end_zone: { y: -1.7 },
  /** The two shoes in the blocks: across, along. */
  starting_blocks: {
    pedals: [
      [0.1, 2.68],
      [-0.1, 3.06],
    ],
    line: 2.19,
  },
  /** Where the course's flags stand along the run: the last one is the one to kick past. */
  grass_course: { flags: [2.3, -0.35] },
  /** The wicket is far enough behind the crease that the bat never crosses it on screen. */
  stumps: { x: 0.22, y: 1.6, crease: 0.1 },
  /** Half a real goal's size, with the boards at theirs. `scored()` stops the ball on the back. */
  field_hockey_goal: { x: [-1.15, 0.85], y: -1.5, top: 1.35, depth: 0.5, board: 0.42 },
  /**
   * The net, 0.7 of a real one and turned toward the shot, and the boards along the far side.
   * `slapped()` stops the puck on the back of the net. `blade` is how high the skates lift a sole.
   */
  ice_rink: {
    goal: { x: -0.3, y: -1.7, half: 0.65, top: 0.86, depth: 0.55 },
    turn: 0.43,
    boards: { x: 1.5, from: [-3.4, 4.2], top: 1.05 },
    blade: 0.055,
  },
  /** The mouth, the point on the floor its net runs back to, and the crease round it. */
  lacrosse_goal: { x: [-0.95, 0.35], y: -1.95, top: 1.45, depth: 1.1, crease: 0.95 },
  /** Under the ball, by the front heel. */
  golf_tee: { x: -0.791, y: -0.054, top: 0.065 },
} as const

/**
 * The hexagonal trap bar the athlete stands in (metres, origin midway between the handles, X along
 * the sleeves, -Y forward). The side handles run front to back at TRAPBAR_HALF_GRIP_X.
 */
export const TRAPBAR_HEX = {
  /** Half length of the front and back rails, and how far each is from the middle. */
  rail: 0.23,
  depth: 0.34,
  /** Where the two slanted tubes of each side meet, and the sleeve starts. */
  corner: 0.47,
  tubeR: 0.016,
  gripR: 0.0175,
  /** Half length of the dark grip on each handle. */
  grip: 0.085,
  sleeveR: 0.024,
  sleeveTo: 0.72,
  /** A full-size plate, so the bar rests on the floor with its handles this high. */
  plateR: 0.22,
  plate: [0.505, 0.575],
} as const

/** Half the distance between the trap bar's handles. Both renderers and build-trap-bar.ts use it. */
export const TRAPBAR_HALF_GRIP_X = 0.31
/** The rest of the earlier renderer's square trap bar (metres, origin midway between the hands). */
export const TRAPBAR_HALF_LEN_Y = 0.26
export const TRAPBAR_SLEEVE_TO = 0.72
export const TRAPBAR_PLATE_R = 0.155
export const TRAPBAR_PLATE_FROM = 0.38
export const TRAPBAR_PLATE_TO = 0.45

/** GROUP_ATTACH: group -> (joint, k0 = 0.05, radius R). k0 is fixed at 0.05 in the shader. */
export const GROUP_ATTACH: readonly { group: number; joint: string; R: number }[] = [
  { group: GROUP.arm_l, joint: 'upperarm_l', R: 0.13 },
  { group: GROUP.leg_l, joint: 'thigh_l', R: 0.2 },
  { group: GROUP.arm_r, joint: 'upperarm_r', R: 0.13 },
  { group: GROUP.leg_r, joint: 'thigh_r', R: 0.2 },
]

// ---------------------------------------------------------------- trunk (round 3, R5 widths)
export const SPINE = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'spine_04',
  'spine_05',
  'neck_01',
] as const
export const SPINE_W = [20.0, 1, 1, 1, 1, 1, 20.0] as const
export const TORSO_S = [0.0, 0.15, 0.32, 0.5, 0.66, 0.8, 0.9, 1.0]
export const TORSO_W = [0.158, 0.156, 0.156, 0.16, 0.162, 0.158, 0.134, 0.078]
export const TORSO_BACK = [0.118, 0.114, 0.11, 0.107, 0.105, 0.103, 0.1, 0.09]
export const TORSO_FRONT = [0.1, 0.097, 0.097, 0.106, 0.118, 0.116, 0.098, 0.066]
export const TORSO_RA = 0.05
export const TORSO_STATIONS = N_CHAIN
export const CHAIN_K = 0.04
/**
 * How far the trunk chain reaches past its stations (its bounding box). The Wedge's widest chest
 * half-width is 0.158 * 1.32 = 0.2086 m, so the reach must clear that by CHAIN_CLEAR (0.07 m):
 * 0.30 - 0.2086 = 0.0914. `chain_dist` in the march shader uses the same number.
 */
export const CHAIN_REACH = 0.3

// ---------------------------------------------------------------- hands and fingers
export const MITTEN_CURL = 60.0 // deg: a hand whose middle finger bends less than this is open
export const MITTEN_R = 1.15
export const MITTEN_K = 0.016
export const FINGERS_FUSED = ['index', 'middle', 'ring', 'pinky'] as const
export const THUMB_RS = [0.015, 0.0138, 0.0128, 0.0118] as const
export const FINGER_RS = [0.0122, 0.0116, 0.0109, 0.01] as const

// ---------------------------------------------------------------- feet, head, clothing
export const BALL_TO_SOLE = 0.0075
/**
 * The shoe creases at the ball of the foot: with the ball on the floor and the heel up, the toe
 * box turns back about the ball by the foot's pitch, so it stays flat on the floor. Radians and
 * metres; driven only by the foot pitch and the ball's height, never authored per clip.
 */
export const TOE_FLEX = {
  /** Pitch below this stays a rigid shoe (a planted foot is never perfectly flat). */
  dead: 0.05,
  /** The most the toes bend back (toe dorsiflexion on a deep lunge's back foot). */
  max: 1.15,
  /** The ball's sole point this high above the floor still bends the toes fully... */
  liftFrom: 0.02,
  /** ...and from this high, none: a foot in the air keeps a rigid shoe. */
  liftTo: 0.05,
} as const
/**
 * The flagship cross-trainer (approved 2026-12-14, character discovery `wedge_soccer_dark`
 * seed 1 with `crossTrainer: true`): one exact side profile per foot, extruded across the foot
 * and bent at the ball by the TOE_FLEX angle. Metres, in the foot frame from the ball's sole
 * point; `foot` and `footH` (WEDGE_RIG) scale them. The profile itself (toe spring, instep,
 * collar scoop, heel counter, waist) lives in `trainer_dist` in the march shader.
 */
export const TRAINER = {
  /** Behind the ankle's projection onto the foot line: heel pad... */
  heelPad: 0.016,
  /** ...plus this much per unit of `foot`. */
  heelReach: 0.06,
  /** Ahead of the ball, per unit of `foot`. */
  toeReach: 0.07,
  /** Height scale of the side profile (the instep tops out at about this), per unit of `footH`. */
  height: 0.145,
  /** Half the width across the forefoot, per unit of `foot`. */
  halfWidth: 0.049,
  /** Blend into the ankle (the leg group's smooth union). */
  k: 0.009,
} as const
export const HEAD_H = 0.3

// ---------------------------------------------------------------- The Wedge (Chalk-Rub Pastel, 2026-12-02)
/**
 * The locked Wedge silhouette: pinch at the joints, reverse-flared forearms and calves, a tapered
 * shield head. Multipliers on the r5 numbers above, or radii in metres. The joints never move.
 */
export const WEDGE_RIG = {
  /** Head size against the r5 head. */
  head: 0.86,
  neck: 0.62,
  /** Shoulder caps: an athletic tee, not pads (was 1.48). */
  shoulder: 1.22,
  /** Keeps the inner-thigh air gap open in the RDL and standing poses. */
  pelvisScale: 0.74,
  torsoDepth: 0.92,
  /** Multipliers on TORSO_W at the eight TORSO_S stations, hip to neck. */
  torsoW: [0.76, 0.5, 0.54, 0.92, 1.24, 1.32, 1.12, 0.96] as const,
  /** The glute seats against r5 (trimmed so the backside reads lean). */
  seat: 0.75,
  /** Radii: upper arm at the shoulder, upper arm at the elbow, forearm belly, wrist. The biceps stay fuller than the forearm. */
  arm: [0.066, 0.042, 0.043, 0.026] as const,
  /** Radii: thigh at the hip, thigh at the knee, calf at the knee, calf belly, ankle. Thigh fuller than calf, round knee. */
  leg: [0.104, 0.06, 0.054, 0.066, 0.033] as const,
  /** Blend radius where the thigh meets the calf: a soft knee, never a point. */
  kneeK: 0.018,
  hand: 1.18,
  /** Hard ceiling 1.22 so the feet never fuse in the RDL or standing. */
  foot: 1.18,
  footH: 0.82,
} as const
