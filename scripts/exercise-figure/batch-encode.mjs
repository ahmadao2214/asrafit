#!/usr/bin/env node
/**
 * Manifest-driven batch extractor & .wfm v2/v3 encoder for WanderFit exercise figures.
 *
 * Usage:
 *   node scripts/exercise-figure/batch-encode.mjs \
 *     --zip /Users/azharahmad/Downloads/ultsportsanimbundle.zip \
 *     [--manifest scripts/exercise-figure/clips.manifest.json] \
 *     [--out assets/exercise-figure] \
 *     [--work <scratch-dir>] \
 *     [--only back_squat,bench_press] \
 *     [--jobs 4] \
 *     [--write-assets]
 */

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { base64Module, encodeMotion, loadClip, norm, sub, trans3 } from './motion-codec.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(HERE, '../..')

function parseArgs(argv) {
  const args = {
    manifest: path.join(HERE, 'clips.manifest.json'),
    zip: path.join(os.homedir(), 'Downloads/ultsportsanimbundle.zip'),
    out: path.join(REPO, 'assets/exercise-figure'),
    work: path.join(os.tmpdir(), 'wf-batch-encode'),
    blender: path.join(os.homedir(), 'Applications/Blender.app/Contents/MacOS/Blender'),
    only: null,
    jobs: 4,
    writeAssets: false,
  }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--manifest') args.manifest = path.resolve(argv[++i])
    else if (a === '--zip') args.zip = path.resolve(argv[++i])
    else if (a === '--out') args.out = path.resolve(argv[++i])
    else if (a === '--work') args.work = path.resolve(argv[++i])
    else if (a === '--blender') args.blender = path.resolve(argv[++i])
    else if (a === '--only') args.only = new Set(argv[++i].split(',').filter(Boolean))
    else if (a === '--jobs') args.jobs = Math.max(1, Number(argv[++i]) || 1)
    else if (a === '--write-assets') args.writeAssets = true
    else throw new Error(`Unknown arg: ${a}`)
  }
  return args
}

function unzipNeeded(zipPath, entries, destDir) {
  const missing = [...entries].filter((e) => !fs.existsSync(path.join(destDir, e)))
  if (missing.length === 0) return
  fs.mkdirSync(destDir, { recursive: true })
  // Python zipfile handles spaces & batch extraction cleanly and fast
  const py = `
import sys, zipfile, os
zpath, dest = sys.argv[1], sys.argv[2]
wanted = sys.argv[3:]
with zipfile.ZipFile(zpath) as z:
    for name in wanted:
        z.extract(name, dest)
`
  execFileSync('python3', ['-c', py, zipPath, destDir, ...missing], { stdio: 'inherit' })
}

function runBlenderExtract(blenderPath, jobPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      blenderPath,
      [
        '-b',
        '--factory-startup',
        '--python-exit-code',
        '1',
        '-P',
        path.join(HERE, 'extract-fbx.py'),
        '--',
        jobPath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d.toString()))
    child.stderr.on('data', (d) => (err += d.toString()))
    child.on('close', (code) => {
      if (code !== 0)
        reject(new Error(`Blender exit ${code}:\n${err.slice(-800)}\n${out.slice(-400)}`))
      else resolve(out)
    })
  })
}

async function runPool(items, concurrency, fn) {
  const results = Array.from({ length: items.length })
  let idx = 0
  async function worker() {
    while (idx < items.length) {
      const i = idx++
      results[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()))
  return results
}

function measureCodecError(clip, recon) {
  let maxJointMm = 0
  let maxPropMm = 0
  let maxProp2Mm = 0
  for (let i = 0; i < clip.frames.length; i++) {
    const a = clip.frames[i]
    const b = recon[i]
    for (const j of Object.keys(a.joints)) {
      maxJointMm = Math.max(maxJointMm, norm(sub(a.joints[j], b.joints[j])) * 1000)
    }
    if (a.propM && b.propM) {
      maxPropMm = Math.max(maxPropMm, norm(sub(trans3(a.propM), trans3(b.propM))) * 1000)
    }
    if (a.prop2M && b.prop2M) {
      maxProp2Mm = Math.max(maxProp2Mm, norm(sub(trans3(a.prop2M), trans3(b.prop2M))) * 1000)
    }
  }
  // Keep unrounded floats for strict gate comparisons (round only when printing)
  return { maxJointMm, maxPropMm, maxProp2Mm }
}

function verifyRuntimeDecode(wfmPath) {
  const code = `
    import fs from 'node:fs'
    import { createFigurePlayer } from '${path.join(REPO, 'lib/exerciseFigure/figurePlayer.ts')}'
    const bytes = new Uint8Array(fs.readFileSync(process.argv[1]))
    const player = createFigurePlayer(bytes)
    for (const p of [0, 0.25, 0.5, 0.75]) {
      const blk = player.packed(p * player.period)
      for (let i = 0; i < blk.length; i++) {
        if (!Number.isFinite(blk[i])) throw new Error('non-finite packed float at ' + i)
      }
    }
  `
  execFileSync('bun', ['-e', code, wfmPath], { stdio: ['ignore', 'pipe', 'pipe'] })
}

async function main() {
  const args = parseArgs(process.argv)
  const manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8'))
  const meshes = manifest.equipmentMeshes ?? {}
  const entries = manifest.clips.filter((c) => !args.only || args.only.has(c.clip))
  if (entries.length === 0) throw new Error('No clips matched manifest / --only')

  const fbxDir = path.join(args.work, 'fbx')
  const dumpDir = path.join(args.work, 'dumps')
  fs.mkdirSync(dumpDir, { recursive: true })

  // 1. Collect and unzip all referenced FBXs
  const needed = new Set()
  const addZip = (p) => {
    if (p) needed.add(p)
  }
  for (const c of entries) {
    addZip(c.body)
    addZip(c.prop_anim)
    addZip(c.prop2_anim)
    addZip(c.env_anim)
    addZip(c.trapbar_left_anim)
    addZip(c.trapbar_right_anim)
    if (c.prop && meshes[c.prop]) addZip(meshes[c.prop])
    if (c.prop2 && meshes[c.prop2]) addZip(meshes[c.prop2])
    if (c.env && meshes[c.env]) addZip(meshes[c.env])
    if (c.trapbar_left_anim && meshes.dumbbell) addZip(meshes.dumbbell)
  }
  console.log(`Unzipping ${needed.size} FBXs (skipping cached)...`)
  unzipNeeded(args.zip, needed, fbxDir)

  // 2. Extract + encode in parallel
  const fbxPath = (rel) => (rel ? path.join(fbxDir, rel) : null)
  const reports = await runPool(entries, args.jobs, async (c) => {
    const clipOut = path.join(dumpDir, c.clip)
    const job = {
      clip: c.clip,
      out_dir: clipOut,
      body: fbxPath(c.body),
      prop: c.prop ?? null,
      prop_anim: fbxPath(c.prop_anim ?? c.trapbar_left_anim),
      prop_mesh:
        c.prop === 'trapbar' && c.trapbar_left_anim
          ? fbxPath(meshes.dumbbell)
          : c.prop && meshes[c.prop]
            ? fbxPath(meshes[c.prop])
            : null,
      prop_bone: c.prop_bone ?? (c.trapbar_left_anim ? 'Handle' : null),
      prop2: c.prop2 ?? (c.trapbar_right_anim ? 'dumbbell' : null),
      prop2_anim: fbxPath(c.prop2_anim ?? c.trapbar_right_anim),
      prop2_mesh:
        c.prop2 && meshes[c.prop2]
          ? fbxPath(meshes[c.prop2])
          : c.trapbar_right_anim
            ? fbxPath(meshes.dumbbell)
            : null,
      prop2_bone: c.prop2_bone ?? (c.trapbar_right_anim ? 'Handle' : null),
      env: c.env ?? null,
      env_anim: fbxPath(c.env_anim),
      env_mesh: c.env && meshes[c.env] ? fbxPath(meshes[c.env]) : null,
      env_bone: c.env_bone ?? 'Handle',
      env_dims: c.env_dims ?? null,
      env_box_size: c.env_box_size ?? null,
      env_auto_under_body: c.env_auto_under_body ?? false,
      first: c.first ?? null,
      last: c.last ?? null,
      az: c.az ?? null,
      aspect: c.aspect ?? null,
      fill: c.fill ?? null,
      key_phase: c.key_phase ?? null,
      z_shift: c.z_shift ?? 0,
    }
    // Special case: synthetic trapbar uses dual dumbbell anims only to compute grip midpoint
    if (c.prop === 'trapbar' && c.trapbar_left_anim && c.trapbar_right_anim) {
      job.trapbar_from_dual_db = true
    }
    const jobFile = path.join(dumpDir, `${c.clip}.job.json`)
    fs.writeFileSync(jobFile, JSON.stringify(job, null, 2))
    const stdout = await runBlenderExtract(args.blender, jobFile)
    const line = stdout.split('\n').find((l) => l.startsWith('EXTRACTED')) ?? ''

    // Encode .wfm (tighten spline tol once if 3D error slightly exceeds 1.0 mm)
    const clip = loadClip(clipOut)
    let enc = encodeMotion(clip)
    let err = measureCodecError(clip, enc.recon)
    if (err.maxJointMm >= 1.0) {
      enc = encodeMotion(clip, { tol: 0.00055 })
      err = measureCodecError(clip, enc.recon)
    }
    const wfmPath = path.join(clipOut, `${c.clip}.wfm`)
    fs.writeFileSync(wfmPath, enc.bytes)

    let runtimeDecodeOk = false
    let runtimeDecodeErr = null
    try {
      verifyRuntimeDecode(wfmPath)
      runtimeDecodeOk = true
    } catch (e) {
      runtimeDecodeErr = String(e?.stderr?.toString() || e?.message || e).trim()
    }

    const gates = clip.consts.gates ?? {}
    const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
    const metricsPresent =
      isNum(err.maxJointMm) &&
      isNum(gates.loopSeamMm) &&
      isNum(gates.minSoleZMm) &&
      isNum(gates.maxBoneDriftMm)
    const gatePass =
      runtimeDecodeOk &&
      metricsPresent &&
      err.maxJointMm < 1.0 &&
      gates.loopSeamMm <= 8.0 &&
      gates.minSoleZMm >= -25.0 &&
      gates.maxBoneDriftMm <= 5.0

    if (args.writeAssets && gatePass) {
      fs.mkdirSync(args.out, { recursive: true })
      fs.writeFileSync(path.join(args.out, `${c.clip}.wfm`), enc.bytes)
      fs.writeFileSync(path.join(args.out, `${c.clip}.wfm.ts`), base64Module(c.clip, enc.bytes))
    }

    const rep = {
      clip: c.clip,
      slugs: c.slugs,
      version: enc.bytes[3],
      bytes: enc.bytes.length,
      frames: clip.frames.length,
      prop: clip.consts.prop ?? null,
      prop2: clip.consts.prop2 ?? null,
      env: clip.consts.env ?? null,
      az: clip.consts.camera.az_deg,
      aspect: clip.consts.camera.aspect,
      ortho: Number(clip.consts.camera.ortho.toFixed(3)),
      keyPhase: clip.consts.key_phase,
      codecErr: err,
      gates,
      runtimeDecodeOk,
      ...(runtimeDecodeErr ? { runtimeDecodeErr } : {}),
      gatePass,
    }
    const fmt = (v, d = 2) =>
      typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : String(v ?? '-')
    console.log(
      `${gatePass ? 'PASS' : 'FAIL'} ${c.clip.padEnd(22)} v${rep.version} ${String(rep.bytes).padStart(4)}B | ` +
        `err=${fmt(err.maxJointMm, 3)}mm seam=${fmt(gates.loopSeamMm)}mm soleZ=${fmt(gates.minSoleZMm)}mm drift=${fmt(gates.maxBoneDriftMm)}mm grip=${fmt(gates.handToGripMm, 1)}mm | ` +
        `az=${rep.az} asp=${rep.aspect.toFixed(1)} key=${rep.keyPhase}` +
        (runtimeDecodeErr ? ` | decodeErr=${runtimeDecodeErr}` : '')
    )
    if (!line) console.warn(`  (no EXTRACTED line for ${c.clip})`)
    return rep
  })

  const reportPath = path.join(args.work, 'report.json')
  fs.writeFileSync(reportPath, JSON.stringify(reports, null, 2))
  const totalBytes = reports.reduce((s, r) => s + r.bytes, 0)
  const passed = reports.filter((r) => r.gatePass).length
  console.log(
    `\nDone: ${reports.length} clips (${passed}/${reports.length} strict gate pass), total ${(totalBytes / 1024).toFixed(1)} KB -> ${reportPath}`
  )
  if (passed < reports.length) {
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
