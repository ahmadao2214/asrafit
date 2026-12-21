import { readFileSync } from 'fs'
import { join } from 'path'

// #264: these signed-in routes draw once the athlete's sport is known
// (useAthleteTheme), so none of them may paint the default sport instead.
const ROUTES = [
  '(athlete)/_layout.tsx',
  '(athlete)/workout/[id].tsx',
  '(athlete)/workout/review/[id].tsx',
  '(athlete)/workout/execute/[id].tsx',
]

describe("athlete routes take the athlete's sport", () => {
  it.each(ROUTES)('%s reads useAthleteTheme and never hardcodes DEFAULT_SPORT', (route) => {
    const source = readFileSync(join(__dirname, '..', route), 'utf8')
    expect({ route, defaultSport: /DEFAULT_SPORT/.test(source) }).toEqual({
      route,
      defaultSport: false,
    })
    expect({ route, theme: /useAthleteTheme\(\)/.test(source) }).toEqual({ route, theme: true })
  })
})
