import fs from 'node:fs'
import path from 'node:path'
import { SPORTS } from '../../convex/seedData'
import { getSportSlug } from '../../lib/intakeUI'
import { MARKS, source, strokeLength } from './build.mjs'

const committed = path.join(__dirname, '../../lib/sportMarks.ts')

describe('sport mark generator', () => {
  it('matches the committed lib/sportMarks.ts (rebuild with node scripts/sport-marks/build.mjs)', () => {
    expect(source()).toBe(fs.readFileSync(committed, 'utf8'))
  })

  it('measures the longest stroke of a path, never short', () => {
    const over = (d, length) => strokeLength(d) >= length && strokeLength(d) <= length * 1.05 + 1
    expect([
      over('M12 50A38 38 0 1 0 88 50A38 38 0 1 0 12 50Z', 2 * Math.PI * 38),
      over('M0 0L30 40M0 0H10V10', 50),
      over('M0 0L10 0L10 10L0 10Z', 40),
    ]).toEqual([true, true, true])
  })

  it('is deterministic', () => {
    expect(source()).toBe(source())
  })

  it('draws every seeded sport and no other', () => {
    expect(Object.keys(MARKS).sort()).toEqual(SPORTS.map((s) => getSportSlug(s.name)).sort())
  })
})
