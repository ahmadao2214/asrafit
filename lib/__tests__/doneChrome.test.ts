import { readFileSync } from 'fs'
import { join } from 'path'

// Issue #210: Done in the signed-in app is a neutral tick plus the word Done.
// Green stays free (intensity low, and soccer's sport colour), so the chrome
// that marks a workout, exercise, set or warmup step done never paints green.
const ROOT = join(__dirname, '..', '..')
const DONE_CHROME = [
  'app/(athlete)/index.tsx',
  'components/screens/training/TodayScreen.tsx',
  'components/screens/training/TrainingParts.tsx',
  'components/screens/training/WarmupScreen.tsx',
  'app/(athlete)/history.tsx',
  'app/(athlete)/profile.tsx',
  'app/(athlete)/workout/[id].tsx',
  'app/(athlete)/workout/execute/[id].tsx',
]
const GREEN = /\$green\d+|\$intensityLow\d+/g

describe('Done chrome', () => {
  it('paints no green in the signed-in screens that mark things done', () => {
    const found = DONE_CHROME.flatMap((file) =>
      (readFileSync(join(ROOT, file), 'utf8').match(GREEN) ?? []).map(
        (token) => `${file}: ${token}`
      )
    )
    expect(found).toEqual([])
  })

  it("keeps DoneWord the word Done in the words colour, and Today's finished board without it", () => {
    const today = readFileSync(join(ROOT, 'components/screens/training/TodayScreen.tsx'), 'utf8')
    const parts = readFileSync(join(ROOT, 'components/screens/training/TrainingParts.tsx'), 'utf8')
    // Today's finished board has neither a FINAL tag nor a Done word (owner, 2026-12-02)
    expect(today).not.toContain('<DoneWord')
    expect(parts).toMatch(
      /export function DoneWord[\s\S]*?<Check size=\{16\} color=\{roles\.words\} \/>[\s\S]*?<Body>Done<\/Body>/
    )
  })
})
