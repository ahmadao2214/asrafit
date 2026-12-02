import { readFileSync } from 'fs'
import { join } from 'path'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { base64ToBytes, decodeMotion, sampleMotion } from '../exerciseFigure/motion'
import { packFrame } from '../exerciseFigure/rig/packFrame'
import { PACKED_BASE_FLOATS, PACKED_FLOATS } from '../exerciseFigure/types'

// Blocks written by the character-discovery prototype's packFrame with the Wedge style and
// CHAIN_REACH = 0.30, from the committed motions (see __fixtures__/rig/README.md). The runtime
// rig must reproduce them on every float: the port changes nothing the prototype approved.
const PARITY = join(__dirname, '../exerciseFigure/__fixtures__/rig-parity')
const TOL = 1e-5
const CASES: [string, number][] = []
for (const clip of ['goblet', 'lunge', 'rdl', 'plank', 'wgs'])
  for (const phase of [0, 0.33, 0.66]) CASES.push([clip, phase])

function load(clip: string, phase: number): Float32Array {
  const name = `${clip}_${String(Math.round(phase * 100)).padStart(2, '0')}.f32`
  const buf = readFileSync(join(PARITY, name))
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
}

describe('packFrame parity with the prototype Wedge packer', () => {
  it.each(CASES)('%s at loop phase %f matches every float to 1e-5', (clip, phase) => {
    const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
    const period = motion.loopFrames / motion.consts.fps
    const got = packFrame(sampleMotion(motion, phase * period), motion.consts)
    const want = load(clip, phase)
    expect(want.length).toBe(PACKED_BASE_FLOATS)
    expect(got.length).toBe(PACKED_FLOATS)
    const bad: { float: number; got: number; want: number }[] = []
    for (let i = 0; i < PACKED_BASE_FLOATS; i++) {
      if (!(Math.abs(got[i] - want[i]) <= TOL)) bad.push({ float: i, got: got[i], want: want[i] })
    }
    for (let i = PACKED_BASE_FLOATS; i < PACKED_FLOATS; i++) {
      if (got[i] !== 0) bad.push({ float: i, got: got[i], want: 0 })
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
})
