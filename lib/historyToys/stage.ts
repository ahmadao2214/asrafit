import type { LineColors } from './colors'
import type { Color, Mesh } from './shape'
import { identity, type Mat4, type Vec3 } from './space'

/** Where a scene is seen from. No perspective: things keep their size. */
export interface Camera {
  /** Turn round the scene, radians. */
  yaw: number
  /** How far it looks down, radians. */
  pitch: number
  /** What is in the middle of the canvas. */
  middle: Vec3
  /** What has to fit, in metres. */
  width: number
  height: number
}

export interface DrawOptions {
  /** One flat colour, unlit. */
  flat?: Color
  /** Outline width in points. Default 1.7; 0 draws none. */
  edge?: number
  /** Default 1. */
  alpha?: number
  /** See-through at this strength, with an outline only round the whole of it. */
  glass?: number
  /** How much its far edges catch the light. Default 0.05. */
  glint?: number
}

/** One mesh, placed. A renderer draws these in order. */
export interface Drawing extends Required<Omit<DrawOptions, 'flat' | 'glass'>> {
  mesh: Mesh
  /** `mesh.version` when it was drawn. */
  version: number
  move: Mat4
  flat: Color | null
  glass: boolean
}

/** Points kept clear round a scene. */
const MARGIN = { x: 24, y: 20 }
const PLAIN = identity()

/**
 * What a scene draws on, and how it finds a finger. It only keeps a list: a renderer
 * (`webgpuRenderer`, `webglRenderer`) puts the list on a real canvas, and a test can read it.
 */
export class Stage {
  drawings: Drawing[] = []
  /** World to camera, row by row: right, up, and toward the viewer. */
  view: [Vec3, Vec3, Vec3] = [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ]
  /** The middle of the canvas in camera space, and points per metre. */
  center: [number, number] = [0, 0]
  pointsPerMetre = 1

  constructor(
    readonly width: number,
    readonly height: number,
    readonly lines: LineColors
  ) {}

  get thread(): Color {
    return this.lines.thread
  }

  /** Clears the list and looks from `camera`. */
  begin({ yaw, pitch, middle, width, height }: Camera) {
    this.drawings = []
    const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)]
    const [cp, sp] = [Math.cos(pitch), Math.sin(pitch)]
    this.view = [
      [cy, sy, 0],
      [-sy * sp, cy * sp, cp],
      [sy * cp, -cy * cp, sp],
    ]
    this.center = [this.along(0, middle), this.along(1, middle)]
    this.pointsPerMetre = Math.min(
      (this.width - MARGIN.x) / width,
      (this.height - MARGIN.y) / height
    )
  }

  draw(mesh: Mesh, move: Mat4 = PLAIN, options: DrawOptions = {}) {
    this.drawings.push({
      mesh,
      version: mesh.version,
      move,
      flat: options.flat ?? null,
      edge: options.edge ?? 1.7,
      alpha: options.glass ?? options.alpha ?? 1,
      glass: options.glass !== undefined,
      glint: options.glint ?? 0.05,
    })
  }

  private along(axis: 0 | 1, p: Vec3) {
    const row = this.view[axis]
    return row[0] * p[0] + row[1] * p[1] + row[2] * p[2]
  }
  /** Canvas points to camera space. */
  private inCamera(x: number, y: number): [number, number] {
    return [
      (x - this.width / 2) / this.pointsPerMetre + this.center[0],
      (this.height / 2 - y) / this.pointsPerMetre + this.center[1],
    ]
  }

  /** Where a point in the scene is on the canvas. */
  toCanvas(p: Vec3): [number, number] {
    return [
      this.width / 2 + (this.along(0, p) - this.center[0]) * this.pointsPerMetre,
      this.height / 2 - (this.along(1, p) - this.center[1]) * this.pointsPerMetre,
    ]
  }
  /** How far from a finger a point in the scene is, in points. */
  distanceFrom(p: Vec3, x: number, y: number) {
    const [px, py] = this.toCanvas(p)
    return Math.hypot(px - x, py - y)
  }
  /** A drag on the canvas, as a move in the scene that faces the viewer. */
  drag(dx: number, dy: number): Vec3 {
    const a = dx / this.pointsPerMetre
    const b = -dy / this.pointsPerMetre
    const [right, up] = this.view
    return [right[0] * a + up[0] * b, right[1] * a + up[1] * b, right[2] * a + up[2] * b]
  }
  /** The point under a finger, on a level `z` high. */
  onFloor(x: number, y: number, z = 0): Vec3 {
    const [right, up] = this.view
    const [a, high] = this.inCamera(x, y)
    const b = high - up[2] * z
    const det = right[0] * up[1] - right[1] * up[0]
    return [(a * up[1] - right[1] * b) / det, (right[0] * b - a * up[0]) / det, z]
  }
  /** The point under a finger, on the upright plane at depth `depth`. */
  onWall(x: number, y: number, depth = 0): Vec3 {
    const [right, up] = this.view
    const [a, b] = this.inCamera(x, y)
    const across = (a - right[1] * depth) / right[0]
    return [across, depth, (b - up[1] * depth - up[0] * across) / up[2]]
  }
}
