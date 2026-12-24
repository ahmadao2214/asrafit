#!/usr/bin/env node
// Structural check for every registered sport board (lib/sportBoards).
//
//   node scripts/boards/check.mjs
//
// For each spec and each of the nine variants it checks that the drawing
// stays inside the shared 0 0 340 700 board, follows SLOT_TABLE in
// lib/drawingSlots.ts, paints with roles only (a raw hex is allowed only in a
// ball prop's own fills), and frames cleanly in the 370×360, 192×187,
// 370×124 and 370×240 frames. Exits 1 with one line per problem.

import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(HERE, '../..')

export const PAINTS = new Set(['words', 'marker', 'boardSurface'])
/** Structural thresholds encoded from the 27-sport blind audit. */
export const MIN_LEG_LENGTH = 45
export const MIN_DAY_TICK_STEP = 14
/** Rendered stage3 day-tick X geometry (matches build.ts: half-span L = 5, strokeWidth = 1.6). */
export const DAY_TICK_HALF = 5
export const DAY_TICK_STROKE_WIDTH = 1.6
const HEX = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g
const EPS = 0.5

const inBoard = (p, W = 340, H = 700) =>
  p.x >= -EPS && p.y >= -EPS && p.x <= W + EPS && p.y <= H + EPS
const boxInBoard = (b) => inBoard({ x: b.x0, y: b.y0 }) && inBoard({ x: b.x1, y: b.y1 })
const boxInCrop = (b, c) =>
  b.x0 >= c.x - EPS && b.y0 >= c.y - EPS && b.x1 <= c.x + c.w + EPS && b.y1 <= c.y + c.h + EPS
const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
const pointInBox = (p, b) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1

function segmentDistance(ax, ay, bx, by, cx, cy, dx, dy) {
  const orient = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px)
  const onSeg = (px, py, qx, qy, rx, ry) =>
    Math.min(px, rx) - 1e-9 <= qx &&
    qx <= Math.max(px, rx) + 1e-9 &&
    Math.min(py, ry) - 1e-9 <= qy &&
    qy <= Math.max(py, ry) + 1e-9
  const o1 = orient(ax, ay, bx, by, cx, cy)
  const o2 = orient(ax, ay, bx, by, dx, dy)
  const o3 = orient(cx, cy, dx, dy, ax, ay)
  const o4 = orient(cx, cy, dx, dy, bx, by)
  if (o1 * o2 < 0 && o3 * o4 < 0) return 0
  if (Math.abs(o1) < 1e-9 && onSeg(ax, ay, cx, cy, bx, by)) return 0
  if (Math.abs(o2) < 1e-9 && onSeg(ax, ay, dx, dy, bx, by)) return 0
  if (Math.abs(o3) < 1e-9 && onSeg(cx, cy, ax, ay, dx, dy)) return 0
  if (Math.abs(o4) < 1e-9 && onSeg(cx, cy, bx, by, dx, dy)) return 0
  const ptSeg = (px, py, x1, y1, x2, y2) => {
    const vx = x2 - x1
    const vy = y2 - y1
    const l2 = vx * vx + vy * vy
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / l2))
    return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy))
  }
  return Math.min(
    ptSeg(ax, ay, cx, cy, dx, dy),
    ptSeg(bx, by, cx, cy, dx, dy),
    ptSeg(cx, cy, ax, ay, bx, by),
    ptSeg(dx, dy, ax, ay, bx, by)
  )
}

/** Minimum centerline distance between the two rendered strokes of two stage3 day-tick X marks. */
export function dayTickStrokeDistance(p, q, half = DAY_TICK_HALF) {
  const s1 = [
    [p.x - half, p.y - half, p.x + half, p.y + half],
    [p.x + half, p.y - half, p.x - half, p.y + half],
  ]
  const s2 = [
    [q.x - half, q.y - half, q.x + half, q.y + half],
    [q.x + half, q.y - half, q.x - half, q.y + half],
  ]
  let best = Infinity
  for (const a of s1) for (const b of s2) best = Math.min(best, segmentDistance(...a, ...b))
  return best
}

/**
 * Every problem with one spec, as plain lines. `boards` is lib/sportBoards,
 * `slots` is lib/drawingSlots.
 */
export function checkSpec(spec, boards, slots) {
  const problems = []
  const bad = (msg) => problems.push(`${spec.sport}: ${msg}`)
  const {
    buildBoard,
    BOARD_VARIANTS,
    BOARD_FRAMES,
    VARIANT_FRAME,
    pathPoints,
    routeLegs,
    dayTickPoints,
    frameContent,
    cropBleed,
    turnBox,
    labelBox,
    MAX_BLEED,
    PHASE_WORDS,
  } = boards

  // SLOT_TABLE grammar.
  const want = slots.SPORT_BOARDS[spec.sport]
  if (!want) bad('is not a seeded sport')
  else {
    for (const key of ['surface', 'finish', 'ball']) {
      if (spec[key] !== want[key]) bad(`${key} is ${spec[key]}, SPORT_BOARDS says ${want[key]}`)
    }
  }
  for (const row of slots.SLOT_TABLE) {
    const fill = row[spec.sport]
    if (row.slot === 'finish' && fill !== spec.finish)
      bad(`finish slot is ${fill}, spec finishes on ${spec.finish}`)
    if (row.slot === 'ball' && fill !== spec.ball)
      bad(`ball slot is ${fill}, spec has ${spec.ball}`)
    if (row.slot === 'athlete' && fill !== 'dot') bad('athlete slot must be a dot')
  }
  if (!spec.finishMarks?.length) bad('has no finish accent')
  if (spec.ball === 'ball' && !spec.ballProp) bad('is a ball sport with no ball prop')
  if (spec.ball === 'none' && spec.ballProp) bad('carries a ball prop but its ball slot is none')
  if (spec.finish === 'scoring' && !spec.target) bad('scores but has no target')
  if (spec.finish !== 'scoring' && !spec.runOut)
    bad('finishes on a line or flag but has no run-out')
  if (!/^First (game|meet|race)$/.test(spec.firstEvent))
    bad(`first event "${spec.firstEvent}" is not "First game", "First meet" or "First race"`)

  // Route: three continuous legs, each long enough to read and keep stage3's seven day ticks clear.
  if (spec.route.legs.length !== 3) bad(`route has ${spec.route.legs.length} legs, not 3`)
  const legs = routeLegs(spec)
  for (let i = 0; i < legs.length; i++) {
    if (legs[i].L < MIN_LEG_LENGTH)
      bad(
        `leg ${i + 1} is ${legs[i].L.toFixed(1)} units long, under the ${MIN_LEG_LENGTH}-unit minimum`
      )
  }
  for (let i = 0; i + 1 < legs.length; i++) {
    const a = legs[i].pts[legs[i].pts.length - 1]
    const b = legs[i + 1].pts[0]
    if (Math.hypot(a.x - b.x, a.y - b.y) > 1)
      bad(
        `leg ${i + 1} ends at (${a.x.toFixed(1)}, ${a.y.toFixed(1)}) but leg ${i + 2} starts at (${b.x.toFixed(1)}, ${b.y.toFixed(1)})`
      )
  }
  if (legs.length >= 2) {
    const ticks = dayTickPoints(legs)
    const tickStep =
      (legs[0].L + legs[1].L - 32 - (legs[0].L * 0.35 + 16)) / Math.max(1, ticks.length - 1)
    if (tickStep < MIN_DAY_TICK_STEP) {
      bad(
        `stage3 day ticks are spaced ${tickStep.toFixed(1)} units apart along the route, under the ${MIN_DAY_TICK_STEP}-unit minimum`
      )
    }
    for (let i = 0; i < ticks.length; i++) {
      for (let j = i + 1; j < ticks.length; j++) {
        const gap = dayTickStrokeDistance(ticks[i], ticks[j])
        if (gap < DAY_TICK_STROKE_WIDTH) {
          bad(
            `stage3 day ticks ${i + 1} and ${j + 1} strokes overlap (${gap.toFixed(2)} units apart, minimum ${DAY_TICK_STROKE_WIDTH})`
          )
        }
      }
    }
  }

  // Every stroked FieldLine must be a single M subpath: sample() only traces the first subpath.
  for (const [name, d] of [
    ...spec.lines.map((l, i) => [`line ${i}`, l.d]),
    ...spec.finishMarks.map((l, i) => [`finish mark ${i}`, l.d]),
  ]) {
    const moves = (d.match(/M/gi) ?? []).length
    if (moves !== 1)
      bad(
        `${name} has ${moves} M subpaths; emit one FieldLine per stroke so sample() keeps every mark`
      )
  }

  // Everything authored stays on the board.
  const authored = [
    ...spec.tints.map((t, i) => [`tint ${i}`, t.d]),
    ...spec.lines.map((l, i) => [`line ${i}`, l.d]),
    ...spec.finishMarks.map((l, i) => [`finish mark ${i}`, l.d]),
    ...spec.route.legs.map((d, i) => [`leg ${i + 1}`, d]),
  ]
  for (const [name, d] of authored) {
    const out = pathPoints(d).find((p) => !inBoard(p))
    if (out) bad(`${name} leaves 0 0 340 700 at (${out.x.toFixed(1)}, ${out.y.toFixed(1)})`)
  }
  for (const p of [spec.target, spec.runOut, spec.ballRest, ...(spec.dots ?? [])].filter(Boolean)) {
    if (!inBoard(p)) bad(`point (${p.x}, ${p.y}) is off the board`)
  }
  for (const l of spec.labels ?? []) {
    if (!boxInBoard(labelBox(l.text.toUpperCase(), l.x, l.y, l.anchor ?? 'start')))
      bad(`field word "${l.text}" runs off the board`)
  }
  if (spec.ballProp && !(spec.ballProp.r > 0)) bad('ball prop has no radius')

  // Each variant.
  const routePts = legs.flatMap((l) => l.pts)
  const expectLegs = {
    stage1: 0,
    stage2: 1,
    stage3: 2,
    stage4: 3,
    reveal: 3,
    program: 3,
    paywallStill: 3,
    finishStrip: 1,
    nextLeg: 2,
  }
  for (const variant of BOARD_VARIANTS) {
    const g = buildBoard(spec, variant)
    const where = `${variant}`
    if (g.route.length !== expectLegs[variant])
      bad(`${where} shows ${g.route.length} legs, expected ${expectLegs[variant]}`)

    // Paint roles only; no raw colour anywhere in the computed drawing, the ball included.
    const hexes = JSON.stringify(g).match(HEX)
    if (hexes) bad(`${where} carries raw colour ${hexes[0]}`)
    const nodes = [
      ...g.field,
      ...g.route,
      ...g.marks,
      ...g.overlay.strokes,
      ...g.dots,
      ...g.labels,
      ...g.overlay.labels,
    ]
    for (const n of nodes)
      if (!PAINTS.has(n.paint)) bad(`${where} ${n.id} paints with "${n.paint}", not a role`)
    for (const n of g.route) if (n.paint !== 'marker') bad(`${where} route ${n.id} is not marker`)

    // Drawn geometry stays on the board.
    for (const n of [...g.field, ...g.route, ...g.marks]) {
      const out = pathPoints(n.d).find((p) => !inBoard(p))
      if (out)
        bad(`${where} ${n.id} leaves the board at (${out.x.toFixed(1)}, ${out.y.toFixed(1)})`)
    }
    for (const l of g.labels)
      if (!boxInBoard(l.halo)) bad(`${where} word ${l.text} runs off the board`)

    // Words: opaque halos, clear of the route and of each other.
    const words = g.labels.filter((l) => l.id.startsWith('phase') || l.id === 'finish-label')
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j < words.length; j++)
        if (overlaps(words[i].halo, words[j].halo))
          bad(`${where} words ${words[i].text} and ${words[j].text} overlap`)
      const hit = routePts.find((p) => pointInBox(p, words[i].halo))
      if (hit)
        bad(
          `${where} word ${words[i].text} sits on the route at (${hit.x.toFixed(1)}, ${hit.y.toFixed(1)})`
        )
    }
    if (variant === 'reveal' || variant === 'program') {
      const texts = words.map((w) => w.text)
      for (const w of PHASE_WORDS)
        if (!texts.includes(w.toUpperCase())) bad(`${where} is missing the phase word ${w}`)
      if (!texts.includes(spec.firstEvent.toUpperCase()))
        bad(`${where} is missing ${spec.firstEvent}`)
    }
    if (variant === 'stage3' && g.marks.filter((m) => m.id.startsWith('day-')).length !== 7)
      bad(`${where} needs seven Mon–Sun ticks`)
    if (variant === 'finishStrip') {
      if (!g.overlay.strokes.some((s) => s.id === 'done-x' && s.paint === 'words'))
        bad(`${where} has no X in the words colour`)
      if (!g.overlay.labels.some((l) => l.text === 'DONE')) bad(`${where} has no Done`)
      if (g.ball) bad(`${where} carries a ball`)
    }
    if ((variant === 'program' || variant === 'paywallStill') && g.totalMs !== 0)
      bad(`${where} should be already drawn, takes ${g.totalMs} ms`)
    if (!(variant === 'program' || variant === 'paywallStill') && g.totalMs <= 0)
      bad(`${where} has no entry`)
    if (g.athlete.r <= 0 || (g.athlete.visible && !inBoard(g.athlete)))
      bad(`${where} athlete dot is off the board`)

    // Framing.
    const frameName = VARIANT_FRAME[variant]
    if (frameName === 'board') {
      if (g.viewBox !== '0 0 340 700') bad(`${where} viewBox is ${g.viewBox}`)
      continue
    }
    const frame = BOARD_FRAMES[frameName]
    const c = g.crop
    if (Math.abs(c.w / c.h - frame.w / frame.h) > 1e-3)
      bad(
        `${where} crop ${c.w.toFixed(1)}×${c.h.toFixed(1)} does not match the ${frame.w}×${frame.h} frame`
      )
    const bleed = cropBleed(c)
    if (bleed > MAX_BLEED + 1e-9)
      bad(
        `${where} crop runs ${(bleed * 100).toFixed(1)}% off the board in the ${frame.w}×${frame.h} frame`
      )
    const content = frameContent(spec, frameName, legs, 1)
    const viewContent = c.rotate ? turnBox(content) : content
    if (!boxInCrop(viewContent, c))
      bad(`${where} does not fit its subject in the ${frame.w}×${frame.h} frame`)
    for (const l of g.overlay.labels)
      if (!boxInCrop(l.halo, c)) bad(`${where} word ${l.text} falls outside the frame`)
    for (const l of g.labels) {
      const b = c.rotate ? turnBox(l.halo) : l.halo
      if (!boxInCrop(b, c)) bad(`${where} word ${l.text} falls outside the frame`)
    }
  }
  return problems
}

/** Raw hexes in board source. Only a ball prop in a sport file may carry one, and only an allowed accent. */
export function checkSources(files) {
  const problems = []
  for (const { file, text } of files) {
    text.split('\n').forEach((line, i) => {
      for (const hex of line.match(HEX) ?? [])
        problems.push(`${file}:${i + 1}: raw colour ${hex}; paint with a sportTheme role`)
    })
  }
  return problems
}

export function boardSourceFiles(root = ROOT) {
  const out = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(full)
      } else if (/\.tsx?$/.test(entry.name)) out.push(full)
    }
  }
  walk(path.join(root, 'lib/sportBoards'))
  out.push(path.join(root, 'components/board/SportBoard.tsx'))
  return out.map((full) => ({
    file: path.relative(root, full),
    text: fs.readFileSync(full, 'utf8'),
  }))
}

/** All problems across every registered board. */
export function runChecks(boards, slots, files) {
  const specs = Object.values(boards.BOARD_SPECS)
  const problems = specs.flatMap((spec) => checkSpec(spec, boards, slots))
  problems.push(...checkSources(files))
  for (const [slug, spec] of Object.entries(boards.BOARD_SPECS)) {
    if (spec.sport !== slug)
      problems.push(`${slug}: registered under the wrong slug (${spec.sport})`)
  }
  return { specs: specs.length, variants: boards.BOARD_VARIANTS.length, problems }
}

/** Load the TypeScript sources in plain Node, the way the Jest node project does (Babel, CommonJS). */
export function loadTs(root = ROOT) {
  const require = createRequire(import.meta.url)
  const babel = require('@babel/core')
  const Module = require('node:module')
  if (!Module._extensions['.ts']) {
    Module._extensions['.ts'] = (mod, filename) => {
      const src = fs.readFileSync(filename, 'utf8')
      const { code } = babel.transformSync(src, {
        filename,
        configFile: false,
        babelrc: false,
        presets: [require.resolve('@babel/preset-typescript')],
        plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
      })
      mod._compile(code, filename)
    }
  }
  return {
    boards: require(path.join(root, 'lib/sportBoards/index.ts')),
    slots: require(path.join(root, 'lib/drawingSlots.ts')),
  }
}

function main() {
  const { boards, slots } = loadTs()
  const { specs, variants, problems } = runChecks(boards, slots, boardSourceFiles())
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    console.error(`\n${problems.length} problem(s) across ${specs} boards × ${variants} variants.`)
    process.exit(1)
  }
  const names = Object.keys(boards.BOARD_SPECS).join(', ')
  console.log(
    `✓ ${specs} boards × ${variants} variants: on the 0 0 340 700 board, SLOT_TABLE grammar, role paint only, framed in 370×360, 192×187, 370×124, 370×240.`
  )
  console.log(`  ${names}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main()
