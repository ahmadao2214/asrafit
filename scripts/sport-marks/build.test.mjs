import fs from 'node:fs'
import path from 'node:path'
import { MARKS, source } from './build.mjs'

const committed = path.join(__dirname, '../../lib/sportMarks.ts')

describe('sport mark generator', () => {
  it('matches the committed lib/sportMarks.ts (rebuild with node scripts/sport-marks/build.mjs)', () => {
    expect(source()).toBe(fs.readFileSync(committed, 'utf8'))
  })

  it('is deterministic', () => {
    expect(source()).toBe(source())
  })

  it('draws 27 sports', () => {
    expect(Object.keys(MARKS)).toHaveLength(27)
  })
})
