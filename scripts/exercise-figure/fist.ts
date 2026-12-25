// A closed fist from the recorded suitcase deadlift, for demos whose hands need a handle.
import type { Vec3 } from '../../lib/exerciseFigure/types'

/** The recorded left fist, from the wrist, metres: +x is out from the body, -y is forward. */
export const FIST: Record<string, Vec3> = {
  index_01: [0.0242, -0.0505, -0.0799],
  index_02: [-0.0123, -0.0497, -0.0981],
  index_03: [-0.0298, -0.0405, -0.0814],
  middle_01: [0.0328, -0.0247, -0.086],
  middle_02: [-0.017, -0.027, -0.0996],
  middle_03: [-0.0276, -0.0213, -0.078],
  ring_01: [0.0311, 0.0001, -0.0866],
  ring_02: [-0.0142, -0.0057, -0.1062],
  ring_03: [-0.0291, -0.0048, -0.0892],
  pinky_01: [0.019, 0.0193, -0.0848],
  pinky_02: [-0.0114, 0.0129, -0.1069],
  pinky_03: [-0.0283, 0.0086, -0.0963],
  thumb_01: [-0.0106, -0.0294, -0.0165],
  thumb_02: [-0.029, -0.0496, -0.0507],
  thumb_03: [-0.0308, -0.0552, -0.081],
}
/** The handle's middle in that fist: between the palm and the curled fingers. */
export const GRIP: Vec3 = [0, -0.018, -0.076]
