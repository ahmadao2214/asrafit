#!/usr/bin/env node
// Write the recorded frames of one clip as a compact test fixture.
//
//   node scripts/exercise-figure/write-motion-fixture.mjs <data dir>/<clip> lib/exerciseFigure/__fixtures__/motion
//
// <clip>.json: the clip constants and the frame layout.
// <clip>.frames.f32: little-endian float32, FLOATS_PER_FRAME per frame:
//   joints in jointNames order (x, y, z each), footUpL, footUpR, headR (9, rows),
//   propM (16, rows; zeros when there is no prop).

import fs from 'node:fs'
import path from 'node:path'
import { JOINT_NAMES, frameAspect, loadClip } from './motion-codec.mjs'

const FLOATS_PER_FRAME = JOINT_NAMES.length * 3 + 3 + 3 + 9 + 16

const [clipDir, outDir] = process.argv.slice(2)
if (!clipDir || !outDir) {
  console.error(
    'usage: node scripts/exercise-figure/write-motion-fixture.mjs <data dir>/<clip> <out dir>'
  )
  process.exit(2)
}
const clip = loadClip(clipDir)
const buf = new Float32Array(clip.frames.length * FLOATS_PER_FRAME)
clip.frames.forEach((f, n) => {
  let o = n * FLOATS_PER_FRAME
  for (const j of JOINT_NAMES) for (const v of f.joints[j]) buf[o++] = v
  for (const v of f.footUpL) buf[o++] = v
  for (const v of f.footUpR) buf[o++] = v
  for (const r of f.headR) for (const v of r) buf[o++] = v
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) buf[o++] = f.propM ? f.propM[r][c] : 0
})
fs.mkdirSync(outDir, { recursive: true })
const { consts } = clip
const meta = {
  clip: consts.clip,
  fps: consts.fps,
  frameCount: clip.frames.length,
  prop: consts.prop ?? null,
  camera: {
    right: consts.camera.right,
    dir: consts.camera.dir,
    up: consts.camera.up,
    uc: consts.camera.uc,
    zc: consts.camera.zc,
    ortho: consts.camera.ortho,
    aspect: frameAspect(consts.camera),
  },
  jointNames: JOINT_NAMES,
  floatsPerFrame: FLOATS_PER_FRAME,
  layout: 'joints (jointNames order, xyz), footUpL, footUpR, headR rows, propM rows',
}
fs.writeFileSync(path.join(outDir, `${clip.name}.json`), JSON.stringify(meta, null, 1) + '\n')
fs.writeFileSync(path.join(outDir, `${clip.name}.frames.f32`), Buffer.from(buf.buffer))
console.log(`${outDir}/${clip.name}.frames.f32: ${buf.byteLength} bytes`)
