import { getSkillLevel, getTrainingPhase } from '../calculations'

it.each([
  [-1, 'Novice'],
  [0.99, 'Novice'],
  [1, 'Moderate'],
  [2.99, 'Moderate'],
  [3, 'Advanced'],
] as const)('assigns %s years of experience to %s', (years, level) => {
  expect(getSkillLevel(years)).toBe(level)
})

it.each([
  [-1, 'In-Season Prep'],
  [4, 'In-Season Prep'],
  [5, 'Pre-Season'],
  [8, 'Pre-Season'],
  [9, 'Off-Season'],
] as const)('assigns %s weeks until season to %s', (weeks, phase) => {
  expect(getTrainingPhase(weeks)).toBe(phase)
})
