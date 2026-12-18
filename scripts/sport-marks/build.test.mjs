import fs from 'node:fs'
import path from 'node:path'
import { SPORTS } from '../../convex/seedData'
import { getSportSlug } from '../../lib/intakeUI'
import { MARKS, source } from './build.mjs'

const committed = path.join(__dirname, '../../lib/sportMarks.ts')

describe('sport mark generator', () => {
  it('matches the committed lib/sportMarks.ts (rebuild with node scripts/sport-marks/build.mjs)', () => {
    expect(source()).toBe(fs.readFileSync(committed, 'utf8'))
  })

  it('is deterministic', () => {
    expect(source()).toBe(source())
  })

  it('draws every seeded sport and no other', () => {
    expect(Object.keys(MARKS).sort()).toEqual(SPORTS.map((s) => getSportSlug(s.name)).sort())
  })
})
