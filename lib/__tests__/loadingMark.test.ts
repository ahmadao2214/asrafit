import {
  DRAW_HOLD_UNTIL,
  DRAW_WIPE_UNTIL,
  LOADING_MARK_VARIANTS,
  NEUTRAL_MARK,
  drawProgress,
  drawWindow,
  hopFamily,
  hopPose,
  lapAngle,
  loadingMarkLayers,
  loadingSport,
  markFootroom,
  pathLength,
  rememberAthleteSport,
  rememberedAthleteSport,
  subscribeRememberedSport,
} from '../loadingMark'
import { SPORT_MARKS } from '../sportMarks'
import { ALL_SPORTS, MUTED_ALPHA, SCHEMES, sportTheme } from '../sportTokens'
import { contrastRatio } from '../contrast'

describe('loadingSport', () => {
  it('knows a Convex name, a slug and the legacy track name', () => {
    expect(loadingSport('Track (Sprints/Jumps)')).toBe('track-sprints-jumps')
    expect(loadingSport('soccer')).toBe('soccer')
    expect(loadingSport('track')).toBe('track-sprints-jumps')
  })

  it('leaves a missing or unknown sport unknown, never basketball', () => {
    expect(loadingSport(undefined)).toBeNull()
    expect(loadingSport(null)).toBeNull()
    expect(loadingSport('')).toBeNull()
    expect(loadingSport('Quidditch')).toBeNull()
  })

  it('draws the neutral ball for an unknown sport', () => {
    expect(loadingMarkLayers(null)).toBe(NEUTRAL_MARK)
    expect(loadingMarkLayers('soccer')).toBe(SPORT_MARKS.soccer)
  })
})

describe('remembered sport', () => {
  afterEach(() => rememberAthleteSport(null))

  it('tells subscribers when the sport changes, once per change, until they leave', () => {
    const heard: (string | null)[] = []
    const leave = subscribeRememberedSport(() => heard.push(rememberedAthleteSport()))
    rememberAthleteSport('Soccer')
    rememberAthleteSport('soccer')
    rememberAthleteSport(null)
    leave()
    rememberAthleteSport('Football')
    expect(heard).toEqual(['soccer', null])
  })
})

describe('hopFamily', () => {
  it('spins balls, tumbles ovals and rocks everything else', () => {
    expect(hopFamily('basketball')).toBe('spin')
    expect(hopFamily(null)).toBe('spin')
    expect(hopFamily('football')).toBe('tumble')
    expect(hopFamily('rugby')).toBe('tumble')
    expect(hopFamily('weightlifting')).toBe('tilt')
  })
})

describe('hopPose', () => {
  const samples = Array.from({ length: 201 }, (_, i) => i / 200)

  it.each(['spin', 'tumble', 'tilt'] as const)('%s starts and ends at rest', (family) => {
    const rest = { lift: 0, scaleX: 1, scaleY: 1, rotate: 0 }
    expect(hopPose(0, family)).toEqual(rest)
    expect(hopPose(0.999, family)).toEqual(rest)
  })

  it('stays on screen: never below the ground, never higher than half the mark', () => {
    const lifts = samples.map((t) => hopPose(t, 'spin').lift)
    expect(Math.min(...lifts)).toBe(0)
    expect(Math.max(...lifts)).toBeLessThanOrEqual(0.5)
  })

  it('hops lower each time', () => {
    const peaks = [0.3, 0.6, 0.76].map((t) => hopPose(t, 'spin').lift)
    expect(peaks[0]).toBeGreaterThan(peaks[1])
    expect(peaks[1]).toBeGreaterThan(peaks[2])
  })

  it('squashes gently, never past 10%', () => {
    for (const t of samples) {
      const pose = hopPose(t, 'spin')
      expect(Math.abs(pose.scaleX - 1)).toBeLessThanOrEqual(0.1)
      expect(Math.abs(pose.scaleY - 1)).toBeLessThanOrEqual(0.1)
    }
  })

  it('moves smoothly: no jump bigger than a few degrees or points between 1/200 steps', () => {
    for (const family of ['spin', 'tumble', 'tilt'] as const) {
      const jumps = samples.slice(1).map((t, i) => {
        const a = hopPose(samples[i], family)
        const b = hopPose(t, family)
        return { t, lift: Math.abs(a.lift - b.lift), rotate: Math.abs(a.rotate - b.rotate) }
      })
      // the full turn wraps from -360 to 0, which is the same pose
      const bad = jumps.filter((j) => j.lift > 0.05 || (j.rotate > 12 && j.rotate < 348))
      expect({ family, bad }).toEqual({ family, bad: [] })
    }
  })
})

describe('draw', () => {
  it('draws, holds, wipes, and is empty again at the end of the loop', () => {
    const [start, end] = drawWindow(0, 3)
    expect(drawProgress(0, start, end)).toEqual([0, 0])
    expect(drawProgress(end, start, end)).toEqual([1, 0])
    expect(drawProgress((end + DRAW_HOLD_UNTIL) / 2, start, end)).toEqual([1, 0])
    expect(drawProgress(DRAW_WIPE_UNTIL, start, end)).toEqual([1, 1])
  })

  it('draws the outline at the app draw-on speed and every seam before the hold', () => {
    expect(drawWindow(0, 4)).toEqual([0, 0.22])
    for (let i = 1; i < 6; i++) {
      const [start, end] = drawWindow(i, 6)
      expect(start).toBeGreaterThan(0)
      expect(end).toBeLessThan(DRAW_HOLD_UNTIL)
    }
  })
})

describe('lapAngle', () => {
  it('runs one full lap per loop, easing in and out', () => {
    expect(lapAngle(0)).toBe(0)
    expect(lapAngle(0.5)).toBeCloseTo(180)
    expect(lapAngle(1)).toBe(360)
    expect(lapAngle(0.05)).toBeLessThan(360 * 0.05)
  })
})

describe('pathLength', () => {
  it('measures lines, H and V', () => {
    expect(pathLength('M0 0L3 4')).toBeCloseTo(5)
    expect(pathLength('M0 0H10V10')).toBeCloseTo(20)
    expect(pathLength('M0 0H10V10Z')).toBeCloseTo(20 + Math.hypot(10, 10))
  })

  it('measures the neutral ball as a circle of radius 38', () => {
    expect(pathLength(NEUTRAL_MARK[0].d)).toBeCloseTo(2 * Math.PI * 38, 0)
  })

  it('measures a quadratic curve between its chord and its control polygon', () => {
    const length = pathLength('M0 0Q50 100 100 0')
    expect(length).toBeGreaterThan(100)
    expect(length).toBeLessThan(2 * Math.hypot(50, 100))
  })

  it('gives every layer of every sport a finite, positive length', () => {
    const bad = ALL_SPORTS.flatMap((sport) =>
      SPORT_MARKS[sport]
        .map((layer, index) => ({ sport, index, length: pathLength(layer.d) }))
        .filter(({ length }) => !Number.isFinite(length) || length <= 0)
    )
    expect(bad).toEqual([])
  })
})

describe('markFootroom', () => {
  it('sets a ball on its line and lifts a mark drawn high on the grid down to it', () => {
    expect(markFootroom(NEUTRAL_MARK)).toBeCloseTo(0.12, 2)
    expect(markFootroom(SPORT_MARKS.weightlifting)).toBeGreaterThan(
      markFootroom(SPORT_MARKS.basketball)
    )
  })

  it('stays inside the grid for every sport', () => {
    const bad = ALL_SPORTS.map((sport) => ({
      sport,
      room: markFootroom(SPORT_MARKS[sport]),
    })).filter(({ room }) => !(room >= 0 && room < 1))
    expect(bad).toEqual([])
  })
})

describe('colour', () => {
  // A graphic needs 3:1 against what sits behind it (WCAG 1.4.11).
  it('draws every sport marker and the neutral words at 3:1 or more on the instrument ground', () => {
    const failures = ALL_SPORTS.flatMap((sport) =>
      SCHEMES.flatMap((scheme) => {
        const theme = sportTheme(sport, scheme)
        const words = scheme === 'chalkboard' ? theme.chalk : theme.ink
        return [
          {
            sport,
            scheme,
            role: 'marker',
            ratio: contrastRatio(theme.marker.hex, theme.instrumentBackground.hex),
          },
          {
            sport,
            scheme,
            role: 'words',
            ratio: contrastRatio(words.hex, theme.instrumentBackground.hex),
          },
        ].filter(({ ratio }) => ratio < 3)
      })
    )
    expect(failures).toEqual([])
  })

  it('keeps the muted opacity the ground hairline uses', () => {
    expect(MUTED_ALPHA).toBe(0.72)
  })
})

it('offers three variants', () => {
  expect(LOADING_MARK_VARIANTS).toEqual(['hop', 'draw', 'lap'])
})
