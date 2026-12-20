import { getExperienceSliderColor, getSportInitials, getSportSlug } from '../intakeUI'
import { SPORTS } from '../../convex/seedData'

it.each([
  [3, '$intensityLow6'],
  [3.1, '$intensityMed6'],
  [6, '$intensityMed6'],
  [6.1, '$intensityHigh6'],
] as const)('chooses the slider color at %s years', (years, color) => {
  expect(getExperienceSliderColor(years)).toBe(color)
})

it.each([
  ['  soccer  ', 'S'],
  ['iCe   hOcKeY', 'IH'],
  ['Track (Outdoor)/Field', 'TO'],
  ['Swimming/Diving', 'SD'],
  ['100 Meter Dash', 'MD'],
  ['5K Running', 'R'],
  ['   ', ''],
])('abbreviates "%s" to at most two initials', (sport, initials) => {
  expect(getSportInitials(sport)).toBe(initials)
})

describe('getSportSlug', () => {
  it('lowercases a single word', () => {
    expect(getSportSlug('Basketball')).toBe('basketball')
  })

  it('joins words with one hyphen', () => {
    expect(getSportSlug('Ultimate Frisbee')).toBe('ultimate-frisbee')
  })

  it('collapses punctuation and trims the ends', () => {
    expect(getSportSlug('Track (Sprints/Jumps)')).toBe('track-sprints-jumps')
    expect(getSportSlug('  Track (Distance) ')).toBe('track-distance')
  })

  it('gives every seeded sport a distinct slug', () => {
    const slugs = SPORTS.map((sport) => getSportSlug(sport.name))
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })
})
