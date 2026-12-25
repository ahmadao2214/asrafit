/**
 * The app's athlete as numbers, in metres: how long each bone is from its parent, and how the
 * hips, shoulders, hands and shoes are put together. Read from the figure's own skeleton.
 */
import type { Vec3 } from './space'

export const LENGTH: Readonly<Record<string, number>> = {
  spine_01: 0.024719,
  spine_02: 0.049866,
  spine_03: 0.076233,
  spine_04: 0.088501,
  spine_05: 0.174988,
  neck_01: 0.119141,
  neck_02: 0.058472,
  head: 0.057556,
  lowerarm_l: 0.270874,
  hand_l: 0.260925,
  calf_l: 0.45752,
  foot_l: 0.417053,
  thumb_02_l: 0.046346,
  thumb_03_l: 0.027154,
  index_02_l: 0.045646,
  index_03_l: 0.024832,
  middle_02_l: 0.049178,
  middle_03_l: 0.029032,
  ring_02_l: 0.042498,
  ring_03_l: 0.032319,
  pinky_02_l: 0.028942,
  pinky_03_l: 0.017884,
  lowerarm_r: 0.270874,
  hand_r: 0.260925,
  calf_r: 0.45752,
  foot_r: 0.417053,
  thumb_02_r: 0.046321,
  thumb_03_r: 0.027142,
  index_02_r: 0.045617,
  index_03_r: 0.024852,
  middle_02_r: 0.049232,
  middle_03_r: 0.029053,
  ring_02_r: 0.042514,
  ring_03_r: 0.032353,
  pinky_02_r: 0.028976,
  pinky_03_r: 0.017896,
}

/** From the parent joint, with the athlete upright. */
export const OFFSET: Readonly<Record<string, Vec3>> = {
  clavicle_l: [0.009187, 0.022183, 0.05485],
  clavicle_r: [-0.009187, 0.022183, 0.05485],
  upperarm_l: [0.152655, 0.004351, 0.005942],
  upperarm_r: [-0.152655, 0.004351, 0.005942],
  thigh_l: [0.111609, -0.002706, -0.032047],
  thigh_r: [-0.111609, -0.002706, -0.032047],
}

/** The finger joints from the wrist: across the hand, along it, and out of its back. */
export const HAND: Readonly<Record<'l' | 'r', Readonly<Record<string, Vec3>>>> = {
  l: {
    thumb_01_l: [0.024611, 0.019352, -0.020301],
    thumb_02_l: [0.050662, 0.051932, -0.040496],
    thumb_03_l: [0.057463, 0.076103, -0.050834],
    index_01_l: [0.03425, 0.08461, -0.008481],
    index_02_l: [0.028662, 0.12247, -0.03336],
    index_03_l: [0.022347, 0.133566, -0.054658],
    middle_01_l: [0.011382, 0.085944, 0.000766],
    middle_02_l: [0.006513, 0.124643, -0.029186],
    middle_03_l: [0.002778, 0.131999, -0.057021],
    ring_01_l: [-0.011382, 0.081246, -0.000766],
    ring_02_l: [-0.015221, 0.117126, -0.023215],
    ring_03_l: [-0.015484, 0.126596, -0.054114],
    pinky_01_l: [-0.03049, 0.076053, -0.008481],
    pinky_02_l: [-0.036502, 0.101891, -0.020054],
    pinky_03_l: [-0.037772, 0.114037, -0.03312],
  },
  r: {
    thumb_01_r: [0.024632, 0.019398, 0.020278],
    thumb_02_r: [0.048006, 0.054756, 0.03896],
    thumb_03_r: [0.045789, 0.081807, 0.038919],
    index_01_r: [0.034278, 0.084626, 0.008475],
    index_02_r: [0.03175, 0.064065, 0.049117],
    index_03_r: [0.040271, 0.048714, 0.031528],
    middle_01_r: [0.011374, 0.085919, -0.00077],
    middle_02_r: [0.011245, 0.064953, 0.043774],
    middle_03_r: [0.01528, 0.046461, 0.021732],
    ring_01_r: [-0.011374, 0.081215, 0.00077],
    ring_02_r: [-0.010082, 0.077744, 0.043122],
    ring_03_r: [-0.006629, 0.047364, 0.032546],
    pinky_01_r: [-0.030497, 0.07607, 0.008475],
    pinky_02_r: [-0.026327, 0.074026, 0.037076],
    pinky_03_r: [-0.025901, 0.056451, 0.03373],
  },
}

/** From the ankle to the ball of the foot. */
export const SHOE: Readonly<Record<'l' | 'r', Vec3>> = {
  l: [0, -0.134165, -0.069689],
  r: [0, -0.134141, -0.069734],
}
