import fs from 'fs'
import path from 'path'
import {
  OBSERVE_ENABLED,
  OBSERVE_FILTERED_PARAMS,
  OBSERVE_SAFE_PARAMS,
  observeConsent,
} from '../observe'
import { maxesParams } from '../reassessmentFlow'

const ROOT = path.join(__dirname, '..', '..')

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full)
    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}

/**
 * Keys of `useLocalSearchParams<{ ... }>` types and of the `params` of route
 * objects (`{ pathname, params: { ... } }`). Spreads are skipped.
 */
function routeParamKeys(): Set<string> {
  const keys = new Set<string>()
  const blocks = /useLocalSearchParams<\{([^}]*)\}>|pathname:[^,{}]+,\s*params:\s*\{([^}]*)\}/g
  for (const dir of ['app', 'components', 'hooks', 'lib']) {
    for (const file of sourceFiles(path.join(ROOT, dir))) {
      for (const match of fs.readFileSync(file, 'utf8').matchAll(blocks)) {
        for (const entry of (match[1] ?? match[2]).split(/[,;\n]/)) {
          const key = entry.trim().match(/^(\w+)\??(?:\s*:|$)/)
          if (key) keys.add(key[1])
        }
      }
    }
  }
  return keys
}

describe('observeConsent', () => {
  const base = { enabled: true, platform: 'ios', resolved: true, optedOut: false }

  it('grants a native athlete who shares usage analytics', () => {
    expect(observeConsent(base)).toBe('granted')
    expect(observeConsent({ ...base, platform: 'android' })).toBe('granted')
  })

  it('revokes for an athlete who opted out', () => {
    expect(observeConsent({ ...base, optedOut: true })).toBe('not-granted')
  })

  it('waits while auth and the stored opt-out are unknown', () => {
    expect(observeConsent({ ...base, resolved: false })).toBeNull()
  })

  it('stays off while disabled, even before auth resolves', () => {
    expect(observeConsent({ ...base, enabled: false })).toBe('not-granted')
    expect(observeConsent({ ...base, enabled: false, resolved: false })).toBe('not-granted')
  })

  it('does nothing on web', () => {
    expect(observeConsent({ ...base, platform: 'web' })).toBeNull()
  })
})

describe('Observe defaults', () => {
  it('ships disabled until the privacy policy names Expo', () => {
    expect(OBSERVE_ENABLED).toBe(false)
  })

  it('never exports raw ids or the check-in answers from routes', () => {
    const answers = { difficulty: 'just_right', energy: 'high', notes: 'Left knee sore' } as const
    const checkIn = Object.keys(maxesParams(answers as never, true))
    expect(checkIn.filter((key) => !OBSERVE_FILTERED_PARAMS.includes(key))).toEqual([])
    expect(OBSERVE_FILTERED_PARAMS).toContain('id')
  })

  it('classifies every route param the app reads or pushes as safe or filtered', () => {
    const keys = routeParamKeys()
    // The scan must see the params it guards, or it proves nothing.
    expect(['id', 'from', 'welcome'].filter((key) => !keys.has(key))).toEqual([])
    const known = new Set([...OBSERVE_SAFE_PARAMS, ...OBSERVE_FILTERED_PARAMS])
    expect([...keys].filter((key) => !known.has(key)).sort()).toEqual([])
  })

  it('keeps the two lists apart', () => {
    expect(OBSERVE_SAFE_PARAMS.filter((key) => OBSERVE_FILTERED_PARAMS.includes(key))).toEqual([])
  })
})
