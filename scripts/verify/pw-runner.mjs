#!/usr/bin/env node
// Runs the Maestro web flows (.maestro/web, .maestro/journeys,
// .maestro/subflows) in headless Chromium through playwright-core, with
// Maestro's own matching rules, so the YAML stays the one source of truth and
// .maestro/native keeps running under Maestro.
//
//   node scripts/verify/pw-runner.mjs <flow.yaml> --url <url> [--out <dir>]
//
// Evidence keeps Maestro's layout, which gallery.mjs and summary.mjs read:
//   <out>/takeScreenshot/<name>.png, <out>/startRecording/<name>.mp4 (or .webm
//   without ffmpeg), <out>/commands.json, <out>/logs/runner.log, and
//   <out>/screenshots/failure.png when a command fails.
// Logged commands are the YAML before interpolation, so ${PERSONA_PASSWORD}
// never reaches a log; run.mjs still scrubs the folder afterwards.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { expectedAssistantAccess } from './flows.mjs'

// Maestro web's Chromium window: 1024 wide, 625 tall inside the browser UI.
export const VIEWPORT = { width: 1024, height: 625 }
// Maestro's Orchestra defaults: a lookup waits 17 s, an optional one 7 s.
export const LOOKUP_TIMEOUT_MS = 17_000
export const OPTIONAL_LOOKUP_TIMEOUT_MS = 7_000
export const LAUNCH_TIMEOUT_MS = 30_000
const POLL_MS = 200

const OWNED_OUT_ENTRIES = new Set([
  '.pw-runner',
  'logs',
  'takeScreenshot',
  'startRecording',
  'screenshots',
  'commands.json',
  'result.json',
  '.scrubbed',
])

const OWNED_OUT_FILES = new Set(['.pw-runner', 'commands.json', 'result.json', '.scrubbed'])
const OWNERSHIP_MARKERS = ['.pw-runner', 'commands.json', 'result.json', '.scrubbed']
const OWNED_LOG_FILES = new Set(['runner.log', 'console.log', 'maestro.log'])

export function isOwnedOutEntry(name) {
  return OWNED_OUT_ENTRIES.has(name) || /^attempt-\d+$/.test(name)
}

function validateLogsDir(dir, rootLabel) {
  const unexpected = []
  for (const name of fs.readdirSync(dir)) {
    const st = fs.lstatSync(path.join(dir, name))
    if (!st.isFile() || !OWNED_LOG_FILES.has(name)) unexpected.push(name)
  }
  if (unexpected.length) {
    throw new Error(
      `Refusing to clean unrecognized --out directory "${rootLabel}" (unexpected in logs/: ${unexpected.slice(0, 5).join(', ')})`
    )
  }
}

function validatePngTree(dir, rootLabel, label) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = fs.lstatSync(full)
    if (st.isDirectory()) {
      validatePngTree(full, rootLabel, `${label}/${name}`)
    } else if (!st.isFile() || !/\.png$/i.test(name)) {
      throw new Error(
        `Refusing to clean unrecognized --out directory "${rootLabel}" (unexpected in ${label}/: ${name})`
      )
    }
  }
}

function validateRecordingDir(dir, rootLabel) {
  for (const name of fs.readdirSync(dir)) {
    const st = fs.lstatSync(path.join(dir, name))
    if (!st.isFile() || !/\.(mp4|webm)$/i.test(name)) {
      throw new Error(
        `Refusing to clean unrecognized --out directory "${rootLabel}" (unexpected in startRecording/: ${name})`
      )
    }
  }
}

function validateOwnedTree(dir, rootLabel, { requireMarker = true, allowAttemptDir = true } = {}) {
  const entries = fs.readdirSync(dir)
  if (!entries.length) return
  let hasMarker = false
  const subChecks = []
  for (const name of entries) {
    const full = path.join(dir, name)
    const st = fs.lstatSync(full)
    if (OWNED_OUT_FILES.has(name)) {
      if (!st.isFile()) {
        throw new Error(
          `Refusing to clean unrecognized --out directory "${rootLabel}" (${name} is not a file)`
        )
      }
      if (OWNERSHIP_MARKERS.includes(name)) hasMarker = true
    } else if (name === 'logs') {
      if (!st.isDirectory()) {
        throw new Error(
          `Refusing to clean unrecognized --out directory "${rootLabel}" (logs is not a directory)`
        )
      }
      subChecks.push(() => validateLogsDir(full, rootLabel))
    } else if (name === 'takeScreenshot' || name === 'screenshots') {
      if (!st.isDirectory()) {
        throw new Error(
          `Refusing to clean unrecognized --out directory "${rootLabel}" (${name} is not a directory)`
        )
      }
      subChecks.push(() => validatePngTree(full, rootLabel, name))
    } else if (name === 'startRecording') {
      if (!st.isDirectory()) {
        throw new Error(
          `Refusing to clean unrecognized --out directory "${rootLabel}" (startRecording is not a directory)`
        )
      }
      subChecks.push(() => validateRecordingDir(full, rootLabel))
    } else if (allowAttemptDir && /^attempt-\d+$/.test(name)) {
      if (!st.isDirectory()) {
        throw new Error(
          `Refusing to clean unrecognized --out directory "${rootLabel}" (${name} is not a directory)`
        )
      }
      subChecks.push(() =>
        validateOwnedTree(full, rootLabel, { requireMarker: false, allowAttemptDir: false })
      )
    } else {
      throw new Error(
        `Refusing to clean unrecognized --out directory "${rootLabel}" (unexpected: ${name})`
      )
    }
  }
  if (requireMarker && !hasMarker) {
    throw new Error(
      `Refusing to clean unrecognized --out directory "${rootLabel}" (missing runner ownership marker)`
    )
  }
  for (const check of subChecks) check()
}

export function prepareOutDir(outDir) {
  if (fs.existsSync(outDir)) {
    const stat = fs.lstatSync(outDir)
    if (!stat.isDirectory()) {
      throw new Error(`Refusing to overwrite non-directory --out path "${outDir}"`)
    }
    validateOwnedTree(outDir, outDir)
    for (const name of fs.readdirSync(outDir)) {
      fs.rmSync(path.join(outDir, name), { recursive: true, force: true })
    }
  }
  fs.mkdirSync(path.join(outDir, 'logs'), { recursive: true })
  fs.writeFileSync(path.join(outDir, '.pw-runner'), '')
}

export function redactText(text, secrets = []) {
  let out = String(text ?? '')
  for (const secret of secrets) {
    if (!secret) continue
    out = out.split(secret).join('[redacted]')
    const jsonEscaped = JSON.stringify(secret).slice(1, -1)
    if (jsonEscaped && jsonEscaped !== secret) {
      out = out.split(jsonEscaped).join('[redacted]')
    }
  }
  return out
}

export function redactValue(value, secrets = []) {
  if (typeof value === 'string') return redactText(value, secrets)
  if (Array.isArray(value)) return value.map((item) => redactValue(item, secrets))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactValue(v, secrets)]))
  }
  return value
}

// --- flow files -----------------------------------------------------------

// Pure: a Maestro flow file is an optional config document, `---`, and a list
// of commands. A file with only a list has an empty config.
export function parseFlowText(text, file = '<flow>') {
  const docs = YAML.parseAllDocuments(text)
  for (const doc of docs) {
    if (doc.errors.length) throw new Error(`${file}: ${doc.errors[0].message}`)
  }
  const values = docs.map((doc) => doc.toJSON())
  let config = {}
  let commands = []
  if (values.length === 1) {
    if (Array.isArray(values[0])) commands = values[0]
    else config = values[0] || {}
  } else if (values.length >= 2) {
    config = values[0] || {}
    commands = values[1] || []
  }
  if (!Array.isArray(commands)) throw new Error(`${file}: the commands must be a list`)
  return { config, commands }
}

export function loadFlow(file) {
  return { file, ...parseFlowText(fs.readFileSync(file, 'utf8'), file) }
}

// Pure: one command entry -> { name, args }. `- stopRecording` is a bare name.
export function commandParts(command) {
  if (typeof command === 'string') return { name: command, args: null }
  const keys = Object.keys(command || {})
  if (keys.length !== 1) throw new Error(`A command has one key: ${JSON.stringify(command)}`)
  return { name: keys[0], args: command[keys[0]] }
}

// --- ${...} interpolation -------------------------------------------------

// Pure: splits "a ${x} b" into literal and script parts, honouring nested
// braces and quotes inside the script.
export function scriptParts(value) {
  const text = String(value)
  const parts = []
  let index = 0
  while (index < text.length) {
    const start = text.indexOf('${', index)
    if (start === -1) {
      parts.push({ literal: text.slice(index) })
      break
    }
    if (start > index) parts.push({ literal: text.slice(index, start) })
    let depth = 0
    let quote = ''
    let end = -1
    for (let i = start + 2; i < text.length; i++) {
      const char = text[i]
      if (quote) {
        if (char === '\\') i++
        else if (char === quote) quote = ''
        continue
      }
      if (char === '"' || char === "'" || char === '`') quote = char
      else if (char === '{') depth++
      else if (char === '}') {
        if (depth === 0) {
          end = i
          break
        }
        depth--
      }
    }
    if (end === -1) {
      parts.push({ literal: text.slice(start) })
      break
    }
    parts.push({ script: text.slice(start + 2, end) })
    index = end + 1
  }
  return parts
}

// The JS scope Maestro gives ${...}: every env var as a global, `output`, and
// `maestro.copiedText`.
export function createScope(env = {}) {
  const scope = { output: {}, maestro: { copiedText: '' } }
  const context = vm.createContext({ ...env, output: scope.output, maestro: scope.maestro })
  scope.context = context
  scope.run = (script) => vm.runInContext(script, context, { timeout: 1000 })
  return scope
}

// Interpolates every ${...} in a string; other values pass through, and
// objects and lists are interpolated field by field.
export function interpolate(value, scope) {
  if (typeof value === 'string') {
    const parts = scriptParts(value)
    if (parts.every((part) => 'literal' in part)) return value
    return parts
      .map((part) => {
        if ('literal' in part) return part.literal
        const result = scope.run(part.script)
        return result === undefined || result === null ? '' : String(result)
      })
      .join('')
  }
  if (Array.isArray(value)) return value.map((item) => interpolate(item, scope))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, scope)]))
  }
  return value
}

// --- selectors --------------------------------------------------------------

// Pure: Maestro compiles every text and id pattern with IGNORE_CASE and
// DOT_MATCHES_ALL and requires a full match; a leading (?i) is that same flag
// in Java syntax. A pattern that is not a valid regex matches literally.
export function maestroRegex(pattern) {
  return { source: `^(?:${String(pattern).replace(/\(\?i\)/g, '')})$`, flags: 'is' }
}

// Pure: a selector argument -> { id?, text?, index?, point?, optional? }.
// A bare string is a text selector, as in Maestro.
export function normalizeSelector(args) {
  if (args === null || args === undefined) return {}
  if (typeof args === 'string' || typeof args === 'number') return { text: String(args) }
  const selector = {}
  for (const key of ['id', 'text', 'index', 'point', 'optional', 'enabled', 'checked']) {
    if (args[key] !== undefined) selector[key] = args[key]
  }
  return selector
}

function regexOf(pattern) {
  const { source, flags } = maestroRegex(pattern)
  try {
    return new RegExp(source, flags)
  } catch {
    const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`^${escaped}$`, flags)
  }
}

// Pure: does one collected element match? `ids` are the element's
// identifiers (testID, nativeID, accessibility label, name, title,
// placeholder); `texts` are what it shows (its own text, an input's value or
// placeholder, or the label of an element that shows no text). Maestro also
// accepts the raw pattern as a literal, which matters for text with brackets.
export function elementMatches(element, selector) {
  const test = (pattern, values) => {
    const regex = regexOf(pattern)
    const literal = String(pattern).replace(/\(\?i\)/g, '')
    return values.some(
      (value) =>
        typeof value === 'string' &&
        value !== '' &&
        (regex.test(value) || value === literal || regex.test(value.replace(/\n/g, ' ')))
    )
  }
  if (selector.id !== undefined && !test(selector.id, element.ids)) return false
  if (selector.text !== undefined && !test(selector.text, element.texts)) return false
  // Maestro's `enabled:` reads the element's own state; an element collected
  // without one (no aria-disabled) is enabled
  if (
    selector.enabled !== undefined &&
    (element.enabled ?? true) !== (selector.enabled === true || selector.enabled === 'true')
  ) {
    return false
  }
  return selector.id !== undefined || selector.text !== undefined
}

// Pure: of the matching elements, keep the deepest (drop any match that is an
// ancestor of another), order them top to bottom then left to right, and pick
// `index` (default 0). Mirrors Maestro's deepestMatchingElement + index.
export function pickMatch(elements, selector, { requireHittable = false } = {}) {
  const matches = elements.filter(
    (element) =>
      element.visible &&
      (!requireHittable || element.hittable !== false) &&
      elementMatches(element, selector)
  )
  const deepest = matches.filter(
    (candidate) =>
      !matches.some((other) => other !== candidate && other.path.startsWith(`${candidate.path}/`))
  )
  deepest.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)
  const index = Number(selector.index ?? 0)
  return { match: deepest[index] || null, count: deepest.length }
}

// Pure: "50%, 80%" or "120, 300" -> pixels in the viewport.
export function parsePoint(value, viewport = VIEWPORT) {
  const parts = String(value)
    .split(',')
    .map((part) => part.trim())
  if (parts.length !== 2) throw new Error(`Not a point: ${value}`)
  const axis = (part, size) =>
    part.endsWith('%') ? (Number.parseFloat(part) / 100) * size : Number.parseFloat(part)
  const x = axis(parts[0], viewport.width)
  const y = axis(parts[1], viewport.height)
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`Not a point: ${value}`)
  return { x, y }
}

// Pure: a swipe's start and end. Maestro's directional swipes run across the
// middle of the screen.
export function swipePoints(args, viewport = VIEWPORT) {
  if (args?.start && args?.end) {
    return { start: parsePoint(args.start, viewport), end: parsePoint(args.end, viewport) }
  }
  const direction = String(args?.direction || args || '').toUpperCase()
  const lines = {
    UP: ['50%, 80%', '50%, 20%'],
    DOWN: ['50%, 20%', '50%, 80%'],
    LEFT: ['80%, 50%', '20%, 50%'],
    RIGHT: ['20%, 50%', '80%, 50%'],
  }
  if (!lines[direction]) throw new Error(`Unsupported swipe: ${JSON.stringify(args)}`)
  return {
    start: parsePoint(lines[direction][0], viewport),
    end: parsePoint(lines[direction][1], viewport),
  }
}

// Runs in the page. Where everything a flow can name is, to see whether it still moves.
export function collectBoxes() {
  return [...document.querySelectorAll('[data-testid]')]
    .map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return [x, y, width, height].map(Math.round).join()
    })
    .join('|')
}

// Runs in the page. Collects every rendered element with what Maestro's web
// hierarchy reports for it: identifiers, text, and on-screen bounds.
export function collectElements() {
  const width = window.innerWidth
  const height = window.innerHeight
  const out = []
  const inline = new Set(['SPAN', 'B', 'I', 'EM', 'STRONG', 'BR'])
  const visit = (node, nodePath) => {
    const children = node.children
    for (let i = 0; i < children.length; i++) {
      const element = children[i]
      const tag = element.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') continue
      const childPath = `${nodePath}/${i}`
      const ids = [
        element.getAttribute('data-testid'),
        element.getAttribute('id'),
        element.getAttribute('aria-label'),
        element.getAttribute('name'),
        element.getAttribute('title'),
        element.getAttribute('placeholder'),
      ].filter(Boolean)
      const texts = []
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        texts.push(
          element.value,
          element.getAttribute('placeholder'),
          element.getAttribute('aria-label')
        )
      } else {
        let own = ''
        let onlyInline = true
        for (const child of element.childNodes) {
          if (child.nodeType === 3) own += child.textContent
          else if (child.nodeType === 1 && !inline.has(child.tagName)) onlyInline = false
        }
        // React Native Web renders nested <Text> as spans inside one div.
        const shown = (onlyInline ? element.textContent : own).replace(/\s+/g, ' ').trim()
        if (shown) texts.push(shown)
        else if (element.hasAttribute('aria-label') && !element.textContent.trim()) {
          texts.push(element.getAttribute('aria-label'))
        }
      }
      if (ids.length || texts.length) {
        // Layout is read only for candidates: Maestro's web driver omits
        // elements that are hidden, clipped by an overflow ancestor, or
        // outside the viewport.
        const isOverflowClipped = (value) =>
          value === 'hidden' || value === 'clip' || value === 'scroll' || value === 'auto'
        const r = element.getBoundingClientRect()
        let left = Math.max(0, r.left)
        let top = Math.max(0, r.top)
        let right = Math.min(width, r.right)
        let bottom = Math.min(height, r.bottom)
        if (getComputedStyle(element).position !== 'fixed') {
          let parent = element.parentElement
          while (parent && parent !== document.documentElement) {
            const style = getComputedStyle(parent)
            const clipX = isOverflowClipped(style.overflowX)
            const clipY = isOverflowClipped(style.overflowY)
            if (clipX || clipY) {
              const pr = parent.getBoundingClientRect()
              if (clipX) {
                const cl = pr.left + parent.clientLeft
                left = Math.max(left, cl)
                right = Math.min(right, cl + parent.clientWidth)
              }
              if (clipY) {
                const ct = pr.top + parent.clientTop
                top = Math.max(top, ct)
                bottom = Math.min(bottom, ct + parent.clientHeight)
              }
              if (right <= left || bottom <= top) break
            }
            parent = parent.parentElement
          }
        }
        const visible =
          right > left &&
          bottom > top &&
          element.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
            contentVisibilityAuto: true,
          })
        let hittable = false
        if (visible) {
          const hit = document.elementFromPoint(left + (right - left) / 2, top + (bottom - top) / 2)
          if (hit) {
            if (element === hit || element.contains(hit)) {
              hittable = true
            } else if (hit.contains(element)) {
              const interactiveTags = new Set(['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'A'])
              const interactiveRoles = new Set([
                'button',
                'link',
                'checkbox',
                'switch',
                'tab',
                'radio',
                'option',
                'menuitem',
                'menuitemcheckbox',
                'menuitemradio',
              ])
              let blockedByDisabledControl = false
              let cur = element
              while (cur && cur !== hit) {
                const role = cur.getAttribute('role')
                const isInteractiveControl =
                  interactiveTags.has(cur.tagName) ||
                  (role ? interactiveRoles.has(role) : false) ||
                  (cur.hasAttribute('tabindex') && cur.getAttribute('tabindex') !== '-1')
                if (isInteractiveControl && getComputedStyle(cur).pointerEvents === 'none') {
                  blockedByDisabledControl = true
                  break
                }
                cur = cur.parentElement
              }
              const hitIsInteractive = Boolean(
                hit.closest?.(
                  'button,a,input,textarea,select,[role="button"],[role="link"],[role="checkbox"],[role="switch"],[role="tab"],[role="radio"],[role="option"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[tabindex]:not([tabindex="-1"])'
                )
              )
              hittable = !blockedByDisabledControl && hitIsInteractive
            }
          }
        }
        out.push({
          path: childPath,
          ids,
          texts: texts.filter(Boolean),
          visible,
          hittable,
          // React Native Web writes a disabled Pressable as aria-disabled
          enabled: !(element.getAttribute('aria-disabled') === 'true' || element.disabled === true),
          rect: { x: left, y: top, width: right - left, height: bottom - top },
        })
      }
      visit(element, childPath)
    }
  }
  if (document.body) visit(document.body, '')
  return out
}

// --- recording --------------------------------------------------------------

export function findFfmpeg({
  timeoutMs = 5_000,
  candidates = [process.env.FFMPEG_PATH, 'ffmpeg'].filter(Boolean),
} = {}) {
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['-version'], {
      stdio: 'ignore',
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
    })
    if (!probe.error && probe.status === 0) return candidate
  }
  return ''
}

// Pure: an ffconcat script that shows each frame until the next one, so the
// video keeps the real pace of the flow.
export function concatScript(frames, endTimestamp) {
  const lines = ['ffconcat version 1.0']
  frames.forEach((frame, index) => {
    const next = index + 1 < frames.length ? frames[index + 1].timestamp : endTimestamp
    const seconds = Math.max(0.04, (next - frame.timestamp) / 1000)
    lines.push(`file '${frame.file}'`, `duration ${seconds.toFixed(3)}`)
  })
  if (frames.length) lines.push(`file '${frames.at(-1).file}'`)
  return `${lines.join('\n')}\n`
}

class Recorder {
  constructor(page, file, log) {
    this.page = page
    this.file = file
    this.log = log
    this.frames = []
    this.dir = ''
    this.mode = ''
  }

  async start() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    if (findFfmpeg()) {
      this.mode = 'frames'
      this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-frames-'))
      this.started = Date.now()
      await this.page.screencast.start({
        size: VIEWPORT,
        quality: 80,
        onFrame: ({ data }) => {
          const file = path.join(this.dir, `${String(this.frames.length).padStart(6, '0')}.jpg`)
          fs.writeFileSync(file, data)
          this.frames.push({ file, timestamp: Date.now() })
        },
      })
      return
    }
    // No ffmpeg on PATH: Playwright's own encoder writes WebM.
    this.mode = 'webm'
    this.file = this.file.replace(/\.mp4$/, '.webm')
    await this.page.screencast.start({ path: this.file, size: VIEWPORT })
  }

  async stop() {
    await this.page.screencast.stop().catch(() => {})
    if (this.mode !== 'frames') return this.file
    try {
      if (!this.frames.length) return ''
      const list = path.join(this.dir, 'frames.txt')
      fs.writeFileSync(list, concatScript(this.frames, Date.now()))
      const result = await runProcess(
        findFfmpeg(),
        [
          '-y',
          '-loglevel',
          'error',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          list,
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-movflags',
          '+faststart',
          this.file,
        ],
        { timeoutMs: 30_000 }
      )
      if (result.status !== 0) {
        this.log(
          result.timedOut
            ? `recording: ${result.stderr.trim()}`
            : `recording: ffmpeg exited ${result.status}: ${result.stderr.trim()}`
        )
        return ''
      }
      return this.file
    } finally {
      fs.rmSync(this.dir, { recursive: true, force: true })
    }
  }
}

export function runProcess(command, args, { timeoutMs = 30_000, killGraceMs = 2_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    let settled = false
    let timedOut = false
    let graceTimer = null

    const finish = (status, extraStderr = '') => {
      if (settled) return
      settled = true
      clearTimeout(timeoutTimer)
      clearTimeout(graceTimer)
      resolve({ status, timedOut, stderr: extraStderr ? `${stderr}${extraStderr}` : stderr })
    }

    const timeoutTimer = setTimeout(() => {
      timedOut = true
      try {
        child.kill('SIGTERM')
      } catch {}
      graceTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL')
        } catch {}
        child.unref?.()
        finish(124, `\nffmpeg timed out after ${timeoutMs}ms`)
      }, killGraceMs)
    }, timeoutMs)

    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', (error) => finish(1, error.message))
    child.on('close', (status, signal) => {
      if (timedOut) {
        finish(124, `\nffmpeg timed out after ${timeoutMs}ms${signal ? ` (${signal})` : ''}`)
        return
      }
      finish(status ?? 1)
    })
  })
}

// --- browser ---------------------------------------------------------------

// Chromium for the runner: VERIFY_CHROMIUM, then Playwright's own download,
// then an installed Chrome or Chromium (GitHub's Ubuntu runners ship Chrome).
export function chromiumCandidates({
  env = process.env,
  platform = process.platform,
  managed = '',
} = {}) {
  const list = [env.VERIFY_CHROMIUM, env.CHROME_PATH, managed]
  if (platform === 'darwin') {
    list.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    )
  } else if (platform === 'linux') {
    list.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium'
    )
  } else if (platform === 'win32') {
    list.push('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  }
  return list.filter(Boolean)
}

export async function findChromium({ exists = fs.existsSync } = {}) {
  let managed = ''
  try {
    const { chromium } = await import('playwright-core')
    managed = chromium.executablePath()
  } catch {
    managed = ''
  }
  return chromiumCandidates({ managed }).find((candidate) => exists(candidate)) || ''
}

export async function launchWithRetry(
  launch,
  options = {},
  { attempts = 2, timeoutMs = LAUNCH_TIMEOUT_MS } = {}
) {
  const launchOptions = { headless: true, timeout: timeoutMs, ...options }
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await launch(launchOptions)
    } catch (error) {
      lastError = error
      const isTimeout = /Timeout \d+ms exceeded/i.test(String(error?.message))
      if (!isTimeout || attempt >= attempts) throw error
    }
  }
  throw lastError
}

// Playwright's own headless shell first (it starts and quits in well under a
// second), then any Chromium findChromium() names.
export async function launchBrowser() {
  const { chromium } = await import('playwright-core')
  if (!process.env.VERIFY_CHROMIUM) {
    try {
      return await launchWithRetry((opts) => chromium.launch(opts))
    } catch (error) {
      if (!/Executable doesn't exist|playwright.* install/i.test(String(error?.message)))
        throw error
    }
  }
  const executablePath = await findChromium()
  if (!executablePath) {
    throw new Error(
      'No Chromium found. Install Google Chrome, run `npx playwright-core install chromium-headless-shell`, or set VERIFY_CHROMIUM.'
    )
  }
  return launchWithRetry((opts) => chromium.launch(opts), { executablePath })
}

// --- the runner -------------------------------------------------------------

// Every Maestro command this runner executes. pw-runner.test.mjs fails when a
// web flow uses one that is not here.
export const SUPPORTED_COMMANDS = [
  'launchApp',
  'openLink',
  'back',
  'runFlow',
  'repeat',
  'evalScript',
  'extendedWaitUntil',
  'assertVisible',
  'assertNotVisible',
  'tapOn',
  'inputText',
  'pressKey',
  'copyTextFrom',
  'swipe',
  'takeScreenshot',
  'startRecording',
  'stopRecording',
  'waitForAnimationToEnd',
]

// pressKey names (case-insensitive) -> Playwright keys. Only the keys Maestro's
// web driver can press, so a flow that passes here also runs under
// VERIFY_ENGINE=maestro. For Space, use `inputText: " "`: both engines send it
// as a real key press to whatever has focus.
export const PRESS_KEYS = {
  enter: 'Enter',
  backspace: 'Backspace',
}

class FlowError extends Error {}

export class FlowRunner {
  constructor({ page, context, outDir, env = {}, log = () => {}, timeouts = {} }) {
    this.page = page
    this.context = context
    this.outDir = outDir
    this.scope = createScope(env)
    this.env = env
    this.lookupTimeoutMs = timeouts.lookup ?? LOOKUP_TIMEOUT_MS
    this.optionalLookupTimeoutMs = timeouts.optionalLookup ?? OPTIONAL_LOOKUP_TIMEOUT_MS
    this.secrets = [
      ...new Set([env.PERSONA_PASSWORD, process.env.PERSONA_PASSWORD].filter(Boolean)),
    ]
    this.log = (line) => log(this.redact(line))
    this.lastInteraction = 0
    this.recorder = null
    this.records = []
    this.cdp = null
  }

  redact(value) {
    return redactText(value, this.secrets)
  }

  // Maestro shortens a lookup by the time since the last tap or input.
  adjusted(timeout) {
    return Math.max(0, timeout - (Date.now() - this.lastInteraction))
  }

  async elements() {
    return this.page.evaluate(collectElements).catch(() => [])
  }

  async find(selector, options) {
    return pickMatch(await this.elements(), selector, options)
  }

  async waitFor(selector, timeout, options) {
    const deadline = Date.now() + timeout
    for (;;) {
      const { match } = await this.find(selector, options)
      if (match) return match
      if (Date.now() >= deadline) return null
      await sleep(POLL_MS)
    }
  }

  // Gives up after `timeout`, or sooner once `looks` looks in a row found it.
  async waitGone(selector, timeout, looks = Infinity) {
    const deadline = Date.now() + timeout
    for (let look = 1; ; look++) {
      const { match } = await this.find(selector)
      if (!match) return true
      if (look >= looks || Date.now() >= deadline) return false
      await sleep(POLL_MS)
    }
  }

  // After a tap, swipe or typing, wait until two looks at the page agree
  // (Maestro's waitForAppToSettle: up to 10 looks, 200 ms apart).
  async settle() {
    let previous = ''
    for (let i = 0; i < 10; i++) {
      const current = await this.page
        .evaluate(
          () =>
            `${location.href}|${document.getElementsByTagName('*').length}|${document.body?.innerText.length ?? 0}`
        )
        .catch(() => '')
      if (current && current === previous) return
      previous = current
      await sleep(200)
    }
  }

  // A sheet that slides or grows keeps its elements and words, so `settle` calls it settled while
  // a tap would land beside its target. Goes on at the timeout, as Maestro does.
  async waitUntilStill(timeout) {
    const deadline = Date.now() + timeout
    let previous = null
    while (Date.now() < deadline) {
      const current = await this.page.evaluate(collectBoxes).catch(() => null)
      if (current !== null && current === previous) return
      previous = current
      await sleep(100)
    }
  }

  // `looks` caps how often a notVisible target is looked at before it counts as staying.
  async condition(condition, { looks } = {}) {
    if (!condition) return true
    if (condition.visible !== undefined) {
      const selector = normalizeSelector(condition.visible)
      if (!(await this.waitFor(selector, this.adjusted(this.optionalLookupTimeoutMs)))) return false
    }
    if (condition.notVisible !== undefined) {
      const selector = normalizeSelector(condition.notVisible)
      const timeout = this.adjusted(this.optionalLookupTimeoutMs)
      if (!(await this.waitGone(selector, timeout, looks))) return false
    }
    if (condition.true !== undefined) {
      const value = condition.true
      if (!(value === true || String(value).trim() === 'true')) return false
    }
    if (condition.platform !== undefined && String(condition.platform).toLowerCase() !== 'web') {
      return false
    }
    return true
  }

  async runFile(file, inherited = {}) {
    const flow = loadFlow(file)
    const env = { ...inherited, ...flow.config?.env }
    await this.runCommands(flow.commands, { file, env })
  }

  async runCommands(commands, frame) {
    for (const command of commands || []) await this.runCommand(command, frame)
  }

  async runCommand(command, frame) {
    const { name, args } = commandParts(command)
    const started = Date.now()
    const safeCommand = redactValue(command, this.secrets)
    const { args: safeArgs } = commandParts(safeCommand)
    const record = {
      file: path.relative(process.cwd(), frame.file),
      command: safeCommand,
      status: 'running',
    }
    this.records.push(record)
    this.log(`${record.file}: ${name} ${safeArgs === null ? '' : JSON.stringify(safeArgs)}`.trim())
    const optional = Boolean(args && typeof args === 'object' && args.optional)
    try {
      await this.execute(name, args, frame)
      record.status = 'passed'
    } catch (error) {
      const safeMessage = this.redact(error.message)
      if (optional && !(error instanceof NestedFailure)) {
        record.status = 'skipped'
        record.error = safeMessage
        this.log(`  optional, continuing: ${safeMessage}`)
      } else {
        record.status = 'failed'
        record.error = safeMessage
        throw error instanceof NestedFailure
          ? error
          : new NestedFailure(this.redact(`${name}: ${safeMessage}`))
      }
    } finally {
      record.ms = Date.now() - started
    }
  }

  async execute(name, rawArgs, frame) {
    const page = this.page
    const args =
      name === 'runFlow' || name === 'repeat' ? rawArgs : interpolate(rawArgs, this.scope)
    switch (name) {
      case 'launchApp': {
        if (args?.clearState) {
          await this.context.clearCookies()
          if (/^https?:/.test(page.url())) {
            await page
              .evaluate(async () => {
                localStorage.clear()
                sessionStorage.clear()
                const dbs = (await indexedDB.databases?.()) || []
                await Promise.all(dbs.map((db) => db.name && indexedDB.deleteDatabase(db.name)))
              })
              .catch(() => {})
          }
        }
        const url = interpolate(this.urlFor(frame), this.scope)
        await page.goto(url, { waitUntil: 'domcontentloaded' })
        this.lastInteraction = Date.now()
        return
      }
      case 'back': {
        await page.goBack({ waitUntil: 'domcontentloaded' })
        this.lastInteraction = Date.now()
        await this.settle()
        return
      }
      case 'openLink': {
        const url = typeof args === 'string' ? args : args.link
        await page.goto(url, { waitUntil: 'domcontentloaded' })
        this.lastInteraction = Date.now()
        return
      }
      case 'runFlow': {
        const spec = typeof rawArgs === 'string' ? { file: rawArgs } : rawArgs || {}
        const env = { ...frame.env, ...interpolate(spec.env || {}, this.scope) }
        Object.assign(this.scope.context, env)
        if (spec.when && !(await this.condition(interpolate(spec.when, this.scope)))) {
          this.log('  condition not met, skipped')
          return
        }
        if (spec.file) {
          await this.runFile(
            path.resolve(path.dirname(frame.file), interpolate(spec.file, this.scope)),
            env
          )
        }
        if (spec.commands) await this.runCommands(spec.commands, { ...frame, env })
        return
      }
      case 'repeat': {
        const times =
          rawArgs?.times !== undefined ? Number(interpolate(rawArgs.times, this.scope)) : Infinity
        if (!Number.isFinite(times) && !rawArgs?.while)
          throw new Error('repeat needs times or while')
        // A loop that only swipes has found its target once two looks in a row see it.
        // A loop that taps gives it the full wait to go away: the app ignores a tap right
        // after the last set (lib/finishGuard.ts).
        const names = (rawArgs.commands || []).map((command) => commandParts(command).name)
        const onlySwipes = names.length > 0 && names.every((name) => name === 'swipe')
        const limits = onlySwipes ? { looks: 2 } : {}
        for (let i = 0; i < times; i++) {
          if (
            rawArgs.while &&
            !(await this.condition(interpolate(rawArgs.while, this.scope), limits))
          )
            break
          await this.runCommands(rawArgs.commands, frame)
        }
        return
      }
      case 'evalScript': {
        // interpolate() already ran the script for its side effects on `output`.
        return
      }
      case 'extendedWaitUntil': {
        const timeout = Number(args?.timeout ?? this.lookupTimeoutMs)
        if (args?.visible !== undefined) {
          const selector = normalizeSelector(args.visible)
          if (!(await this.waitFor(selector, timeout))) {
            throw new Error(`${describe(selector)} not visible within ${timeout} ms`)
          }
        }
        if (args?.notVisible !== undefined) {
          const selector = normalizeSelector(args.notVisible)
          if (!(await this.waitGone(selector, timeout))) {
            throw new Error(`${describe(selector)} still visible after ${timeout} ms`)
          }
        }
        return
      }
      case 'assertVisible': {
        const selector = normalizeSelector(args)
        const timeout = this.adjusted(
          selector.optional ? this.optionalLookupTimeoutMs : this.lookupTimeoutMs
        )
        if (!(await this.waitFor(selector, timeout))) {
          throw new Error(`Assertion is false: ${describe(selector)} is visible`)
        }
        return
      }
      case 'assertNotVisible': {
        const selector = normalizeSelector(args)
        if (!(await this.waitGone(selector, this.adjusted(this.lookupTimeoutMs)))) {
          throw new Error(`Assertion is false: ${describe(selector)} is not visible`)
        }
        return
      }
      case 'tapOn': {
        const selector = normalizeSelector(args)
        let point
        if (selector.point !== undefined) {
          point = parsePoint(selector.point, page.viewportSize() || VIEWPORT)
        } else {
          const timeout = selector.optional ? this.optionalLookupTimeoutMs : this.lookupTimeoutMs
          const match = await this.waitFor(selector, timeout, { requireHittable: true })
          if (!match) throw new Error(`Element not found: ${describe(selector)}`)
          point = {
            x: match.rect.x + match.rect.width / 2,
            y: match.rect.y + match.rect.height / 2,
          }
        }
        await page.mouse.click(point.x, point.y)
        this.lastInteraction = Date.now()
        await this.settle()
        return
      }
      case 'inputText': {
        const text = typeof args === 'string' || typeof args === 'number' ? String(args) : args.text
        await page.keyboard.type(String(text))
        this.lastInteraction = Date.now()
        await this.settle()
        return
      }
      case 'pressKey': {
        // Presses a key on whatever has focus, as Maestro's pressKey does. A
        // tap leaves focus on the control it pressed, so `tapOn` then
        // `pressKey` drives that control from the keyboard.
        const name = String(typeof args === 'string' ? args : args?.key)
        const key = PRESS_KEYS[name.toLowerCase()]
        if (!key) throw new Error(`Unsupported key "${name}" for pressKey`)
        await page.keyboard.press(key)
        this.lastInteraction = Date.now()
        await this.settle()
        return
      }
      case 'copyTextFrom': {
        const selector = normalizeSelector(args)
        const match = await this.waitFor(selector, LOOKUP_TIMEOUT_MS)
        if (!match) throw new Error(`Element not found: ${describe(selector)}`)
        this.scope.maestro.copiedText = match.texts[0] ?? match.ids[0] ?? ''
        return
      }
      case 'swipe': {
        const { start, end } = swipePoints(args, page.viewportSize() || VIEWPORT)
        await this.swipe(start, end, Number(args?.duration ?? 400))
        this.lastInteraction = Date.now()
        await this.settle()
        return
      }
      case 'takeScreenshot': {
        const name = typeof args === 'string' ? args : args.path
        const file = path.join(this.outDir, 'takeScreenshot', `${name}.png`)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        await page.screenshot({ path: file })
        return
      }
      case 'startRecording': {
        const name = typeof args === 'string' ? args : args?.path || 'recording'
        if (this.recorder) await this.recorder.stop()
        this.recorder = new Recorder(
          page,
          path.join(this.outDir, 'startRecording', `${name}.mp4`),
          this.log
        )
        try {
          await this.recorder.start()
        } catch (error) {
          // A missing video never fails a journey; the screenshots still land.
          this.log(`  recording unavailable: ${error.message.split('\n')[0]}`)
          this.recorder = null
        }
        return
      }
      case 'stopRecording': {
        await this.stopRecording()
        return
      }
      case 'waitForAnimationToEnd': {
        await this.settle()
        await this.waitUntilStill(Number(args?.timeout ?? 3_000))
        return
      }
      default:
        throw new Error(`Unsupported command "${name}" in ${frame.file}`)
    }
  }

  urlFor(frame) {
    const flow = loadFlow(frame.file)
    return flow.config?.url || this.env.VERIFY_URL
  }

  async stopRecording() {
    if (!this.recorder) return ''
    const recorder = this.recorder
    this.recorder = null
    const file = await recorder.stop()
    if (file) this.log(`recording: ${path.relative(this.outDir, file)}`)
    return file
  }

  // A touch drag, which scrolls a React Native ScrollView where the window
  // does not move. When no scroll container moved, a wheel at the start point
  // scrolls the innermost one instead.
  async swipe(start, end, duration) {
    const page = this.page
    const before = await page.evaluate(scrollState, start).catch(() => null)
    if (!this.cdp) this.cdp = await this.context.newCDPSession(page)
    const steps = Math.max(5, Math.round(duration / 16))
    const touch = (type, x, y) =>
      this.cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }],
      })
    await touch('touchStart', start.x, start.y)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      await touch('touchMove', start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t)
      await sleep(duration / steps)
    }
    await touch('touchEnd', end.x, end.y)
    await sleep(150)
    const after = await page.evaluate(scrollState, start).catch(() => null)
    if (before && after && before === after) {
      this.log('  the touch drag scrolled nothing; scrolling with the wheel')
      await page.mouse.move(start.x, start.y)
      await page.mouse.wheel(start.x - end.x, start.y - end.y)
      await sleep(150)
    }
  }

  async failureScreenshot() {
    const file = path.join(this.outDir, 'screenshots', 'failure.png')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    await this.page.screenshot({ path: file }).catch(() => {})
  }
}

class NestedFailure extends FlowError {}

// Runs in the page: the scroll offsets of the window and of every scroll
// container under a point, as one string.
function scrollState(point) {
  const parts = [`${window.scrollX},${window.scrollY}`]
  let node = document.elementFromPoint(point.x, point.y)
  while (node && node !== document.documentElement) {
    if (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) {
      parts.push(`${node.scrollLeft},${node.scrollTop}`)
    }
    node = node.parentElement
  }
  return parts.join('|')
}

function describe(selector) {
  const parts = []
  if (selector.id !== undefined) parts.push(`id "${selector.id}"`)
  if (selector.text !== undefined) parts.push(`text "${selector.text}"`)
  if (selector.index !== undefined) parts.push(`index ${selector.index}`)
  if (selector.enabled !== undefined) parts.push(`enabled ${selector.enabled}`)
  return parts.join(', ') || JSON.stringify(selector)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// Runs one flow file in its own browser context. Resolves with
// { status: 'passed' | 'failed', error?, seconds }; never rejects for a flow
// failure. `env` holds VERIFY_URL and, for a persona, PERSONA_EMAIL and
// PERSONA_PASSWORD.
export async function runFlowFile({
  browser,
  file,
  outDir,
  env = {},
  echo = console.log,
  timeouts,
}) {
  prepareOutDir(outDir)
  const secrets = [...new Set([env.PERSONA_PASSWORD, process.env.PERSONA_PASSWORD].filter(Boolean))]
  const scrub = (value) => redactText(value, secrets)
  const logLines = []
  const log = (line) => {
    const clean = scrub(line)
    const stamped = `${new Date().toISOString().slice(11, 23)} ${clean}`
    logLines.push(stamped)
    echo?.(`[${path.basename(file, '.yaml')}] ${clean}`)
  }
  const consoleLines = []
  const started = Date.now()
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    locale: 'en-US',
    // The personas are seeded on UTC days (convex/e2e.ts), so the athlete lives on them too
    timezoneId: 'UTC',
  })
  const page = await context.newPage()
  page.on('console', (message) => consoleLines.push(scrub(`[${message.type()}] ${message.text()}`)))
  page.on('pageerror', (error) => consoleLines.push(scrub(`[pageerror] ${error.message}`)))
  const runner = new FlowRunner({ page, context, outDir, env, log, timeouts })
  let result
  try {
    await runner.runFile(path.resolve(file), env)
    result = { status: 'passed' }
  } catch (error) {
    const safeError = scrub(error.message)
    log(`FAILED: ${safeError}`)
    await runner.failureScreenshot()
    result = { status: 'failed', error: safeError }
  } finally {
    await runner.stopRecording().catch((error) => log(`recording failed: ${error.message}`))
    await context.close().catch(() => {})
    fs.writeFileSync(
      path.join(outDir, 'commands.json'),
      scrub(JSON.stringify(runner.records, null, 2))
    )
    fs.writeFileSync(path.join(outDir, 'logs', 'runner.log'), `${logLines.join('\n')}\n`)
    fs.writeFileSync(path.join(outDir, 'logs', 'console.log'), `${consoleLines.join('\n')}\n`)
  }
  result.seconds = Math.round((Date.now() - started) / 1000)
  log(`${result.status} in ${result.seconds}s`)
  return result
}

function argValue(argv, name) {
  const index = argv.indexOf(name)
  return index === -1 ? '' : argv[index + 1] || ''
}

export function standaloneFlowEnv(url, source = process.env) {
  const env = {
    VERIFY_URL: url,
    VERIFY_ASSISTANT_ACCESS: expectedAssistantAccess(source.VERIFY_ASSISTANT_ACCESS),
  }
  for (const name of ['PERSONA_EMAIL', 'PERSONA_PASSWORD']) {
    if (source[name]) env[name] = source[name]
  }
  return env
}

async function main(argv) {
  const file = argv.find((arg, i) => !arg.startsWith('--') && !argv[i - 1]?.startsWith('--'))
  const url = argValue(argv, '--url') || process.env.VERIFY_URL
  if (!file || !url) {
    console.error('Usage: node scripts/verify/pw-runner.mjs <flow.yaml> --url <url> [--out <dir>]')
    process.exit(2)
  }
  const outDir =
    argValue(argv, '--out') || path.join(os.tmpdir(), `pw-${path.basename(file, '.yaml')}`)
  const env = standaloneFlowEnv(url)
  const browser = await launchBrowser()
  let exitCode = 0
  try {
    const result = await runFlowFile({ browser, file, outDir, env })
    console.log(`evidence: ${outDir}`)
    if (result.status !== 'passed') exitCode = 1
  } finally {
    await browser.close().catch(() => {})
  }
  if (exitCode !== 0) process.exitCode = exitCode
}

const invokedDirectly =
  process.argv[1] &&
  fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))

if (invokedDirectly) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message || error)
    process.exit(1)
  })
}
