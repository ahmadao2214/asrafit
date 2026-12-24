import { MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  PAYOFF_PHASES,
  PAYOFF_TIMES,
  SUPPORTING_TINT,
  createPayoffSequencePlayer,
  type PayoffSequencePlayer,
} from '../exerciseFigure/chalk/payoffSequence'
import { CHALK_MUSCLE_REGIONS } from '../exerciseFigure/chalk/muscles'
import { chalkPalette } from '../exerciseFigure/chalk/palette'
import { BONE_FLOATS } from '../exerciseFigure/chalk/renderer'
import { REST, apply } from '../exerciseFigure/chalk/pose'
import { CHALK_GEAR_SHADER, CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { JOINT_NAMES, base64ToBytes, decodeMotion, sampleMotion } from '../exerciseFigure/motion'
import { flashSurfaces, generalFlashes, redFlashes } from './support/flashes'
import { CASES, FRAME, faded, fakeGpu, play, playTo } from './support/payoff'

describe('payoff muscle glow', () => {
  interface Lit {
    at: number
    glow: number
    /** How much of it shows: nothing once the athlete has faded into the board. */
    seen: number
    muscles: string
    supporting: string
  }
  /** The glow of every frame over `seconds`. */
  function glows(player: PayoffSequencePlayer, seconds: number, from = 0): Lit[] {
    const seen: Lit[] = []
    play(player, from, seconds, (block, at) => {
      const { glow, primary, supporting } = player.getInk()
      seen.push({
        at,
        glow,
        seen: glow * (1 - faded(block)),
        muscles: primary.join(),
        supporting: supporting.join(),
      })
    })
    return seen
  }
  const between = (seen: readonly Lit[], a: number, b: number) =>
    seen.filter(({ at }) => at >= a && at <= b).map(({ glow }) => glow)
  const openings = new Map<string, Lit[]>()
  /** The first 10 s, played once for each case. */
  function opening(sport: string, categoryId: number | null): readonly Lit[] {
    const key = `${sport} ${categoryId}`
    let seen = openings.get(key)
    if (!seen) {
      seen = glows(createPayoffSequencePlayer({ sport, categoryId }), 10)
      openings.set(key, seen)
    }
    return seen
  }

  it('charges the squat, springs the jump, launches the dunk and slams it clean', () => {
    const seen = opening('basketball', null)
    expect(seen[0].glow).toBeLessThan(0.02)
    expect(Math.min(...between(seen, 0.45, 0.95))).toBeGreaterThanOrEqual(0.95)
    expect(Math.min(...between(seen, 1.65, 1.72))).toBeGreaterThanOrEqual(0.95)
    // The run-up and gather: dunk 0.17 to 0.5 s.
    expect(Math.max(...between(seen, 2, 2.39))).toBe(0)
    // The plant and takeoff: dunk 0.77 to 0.98 s.
    expect(Math.min(...between(seen, 2.72, 2.95))).toBeGreaterThanOrEqual(0.95)
    // The slam: dunk 1.35 to 1.6 s.
    expect(Math.max(...between(seen, 3.4, 3.69))).toBe(0)
    const landing = Math.max(...between(seen, 3.75, PAYOFF_TIMES.land))
    expect(landing).toBeGreaterThan(0.4)
    expect(landing).toBeLessThan(0.5)
    // The athlete stands up clean, and the calves do not stay lit.
    expect(Math.max(...between(seen, PAYOFF_TIMES.land + 0.05, 6))).toBe(0)
    expect(seen.find(({ at }) => at > 5)!.muscles).toBe('quads,glutes')
  })

  it('launches a chosen dunk from a clean run-up too', () => {
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const t = play(player, 0, 5.5)
    player.selectPhase('sharpen')
    const seen = glows(player, 3, t)
    expect(Math.max(...between(seen, 0, 0.6))).toBe(0)
    expect(Math.max(...between(seen, 0.9, 1.2))).toBe(1)
    expect(Math.max(...between(seen, 1.65, 1.88))).toBe(0)
  })

  it.each(CASES)('%s rests and lights up in every phase', (_chain, sport, categoryId) => {
    const seen = opening(sport, categoryId)
    const { train, sharpen, land } = PAYOFF_TIMES
    for (const [a, b] of [
      [0, train],
      [train, sharpen],
      [sharpen, land],
    ]) {
      const phase = between(seen, a, b)
      expect(Math.min(...phase)).toBeLessThanOrEqual(0.25)
      expect(Math.max(...phase)).toBeGreaterThanOrEqual(0.9)
    }
  })

  it.each(CASES)('%s never snaps, the lit core included', (_chain, sport, categoryId) => {
    const player = createPayoffSequencePlayer({ sport, categoryId })
    let last: Lit | null = null
    let step = 0
    let snap = 0
    const watch = (now: Lit) => {
      if (last) step = Math.max(step, Math.abs(now.seen - last.seen))
      // Different muscles may only take over while next to nothing is lit.
      if (last && (last.muscles !== now.muscles || last.supporting !== now.supporting))
        snap = Math.max(snap, last.seen, now.seen)
      last = now
    }
    opening(sport, categoryId).forEach(watch)
    let t = playTo(player, 10)
    for (const phase of ['train', 'build', 'sharpen', 'build', 'sharpen', 'train'] as const) {
      player.selectPhase(phase)
      glows(player, 1.3, t).forEach(watch)
      t += Math.round(1.3 / FRAME) * FRAME
    }
    expect(step).toBeLessThan(0.3)
    expect(snap).toBeLessThan(0.25)
  })

  it('peaks each sprint stride while a foot is on the floor', () => {
    const sprint = decodeMotion(base64ToBytes(MOTION_BASE64.sprint))
    const player = createPayoffSequencePlayer({ sport: 'curling', categoryId: 1 })
    const seen = glows(player, 4.1).filter(({ at }) => at > 2.4)
    const peaks = seen.filter(
      ({ glow }, i) =>
        i && i < seen.length - 1 && glow > seen[i - 1].glow && glow >= seen[i + 1].glow
    )
    expect(peaks.length).toBeGreaterThanOrEqual(3)
    // One pulse per full 0.5 s stride, centred on ground contact at 0.09 s.
    const { ball_l, ball_r } = sampleMotion(sprint, 0.09).joints
    expect(Math.min(ball_l[2], ball_r[2])).toBeLessThan(0.015)
    expect(Math.min(...peaks.map(({ glow }) => glow))).toBeGreaterThan(0.9)
    expect(Math.min(...seen.map(({ glow }) => glow))).toBeLessThan(0.2)
  })

  /** Every way to play a chain: the opening, each phase, and taps a second apart. */
  function everyWay(sport: string, categoryId: number | null): Record<string, readonly Lit[]> {
    const phases = PAYOFF_PHASES.map((phase) => {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      player.selectPhase(phase)
      return [phase, glows(player, 6)]
    })
    const player = createPayoffSequencePlayer({ sport, categoryId })
    const taps = opening(sport, categoryId).slice(0, Math.round(5 / FRAME))
    playTo(player, 5)
    for (const phase of ['train', 'build', 'sharpen', 'build', 'sharpen', 'train'] as const) {
      const from = taps[taps.length - 1].at
      player.selectPhase(phase)
      taps.push(...glows(player, 1, from).map((lit) => ({ ...lit, at: lit.at + from })))
    }
    return { opening: opening(sport, categoryId), ...Object.fromEntries(phases), taps }
  }

  it.each(CASES)(
    '%s stays at or below three flashes a second, general and red',
    (_chain, sport, categoryId) => {
      const surfaces = flashSurfaces()
      expect(surfaces).toHaveLength(80)
      const over: string[] = []
      let most = 0
      for (const [way, samples] of Object.entries(everyWay(sport, categoryId)))
        for (const surface of surfaces) {
          const general = generalFlashes(samples, surface)
          const red = redFlashes(samples, surface)
          most = Math.max(most, red)
          if (general > 3 || red > 3) over.push(`${way}: ${general} general, ${red} red`)
        }
      expect(over).toEqual([])
      // The Ember marker is saturated red, so this has something to count.
      expect(most).toBeGreaterThanOrEqual(1)
    },
    30_000
  )

  it('holds build and train lit, and sharpen clean, under Reduce Motion', () => {
    for (const [, sport, categoryId] of CASES) {
      const player = createPayoffSequencePlayer({ sport, categoryId, reduceMotion: true })
      const held = PAYOFF_PHASES.map((phase) => {
        player.selectPhase(phase)
        player.packed(0)
        return player.getInk().glow
      })
      expect(held).toEqual([1, 1, 0])
    }
  })

  it('fades the pigment, tints the core, and leaves the muscle flags whole', () => {
    const { gpu, seen, target } = fakeGpu()
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const palette = chalkPalette('', 'basketball', 'chalkboard')
    const before = palette.slice()
    const renderer = player.createRenderer(gpu, {
      format: 'rgba8unorm',
      width: 100,
      height: 120,
      palette,
    })
    let dimmed = 0
    play(player, 0, 5, (block) => {
      renderer.render(target, block)
      const { glow, primary, supporting } = player.getInk()
      if (glow > 0.1 && glow < 0.9) dimmed++
      expect(seen.palette[7]).toBeCloseTo(Math.max(1 - glow, 0.002), 6)
      expect(Array.from(seen.palette.subarray(8, 24))).toEqual(
        CHALK_MUSCLE_REGIONS.map((name) => Number(glow > 0.005 && primary.includes(name)))
      )
      expect(Array.from(seen.palette.subarray(24, 40))).toEqual(
        CHALK_MUSCLE_REGIONS.map((name) => Number(glow > 0.005 && supporting.includes(name)))
      )
      // Solid and weaker than the legs, and it fades out with them.
      expect(seen.palette[67]).toBeCloseTo(SUPPORTING_TINT * glow, 6)
    })
    expect(dimmed).toBeGreaterThan(20)
    // The caller's own palette is never written to.
    expect(palette).toEqual(before)
  })

  it('reaches 5 m deep in the gear program only', () => {
    expect(CHALK_GEAR_SHADER).toContain('.5+.1*dot(p,scene.dir.xyz)')
    expect(CHALK_SHADER).toContain('.5+.125*dot(p,scene.dir.xyz)')
  })

  it('climbs with the distance runner, so the run-up stays level in the frame', () => {
    const player = createPayoffSequencePlayer({ sport: 'track-distance' })
    const heights: number[] = []
    play(player, 0, 3.9, (b, at) => {
      if (at < 2.6) return
      const scene = b.subarray(BONE_FLOATS)
      const p = apply(b, JOINT_NAMES.indexOf('pelvis'), REST.pelvis)
      const up = p[0] * scene[8] + p[1] * scene[9] + p[2] * scene[10]
      heights.push((up - scene[7]) * scene[11] * 0.8)
    })
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.18)
  })

  it('leaves every exercise demo inked in full, with its hatching', () => {
    for (const slug of ['', 'back_squat', 'jump_squat', 'cable_woodchop'])
      for (const scheme of ['chalkboard', 'whiteboard'] as const) {
        const palette = chalkPalette(slug, 'basketball', scheme)
        expect([palette[7], palette[67]]).toEqual([0, 0])
      }
    // At 0 the shader takes the hatching exactly as it was, and nothing past the next line reads the switch.
    expect(CHALK_SHADER).toContain(
      'let support=select(mix(paint.shortsHigh.rgb,paint.hatch.rgb,stripe),mix(col,ma,paint.hatch.w),paint.hatch.w>0.);'
    )
    // The payoff's tint arrives faded (`writeInk`), so only the hatching fades here.
    expect(CHALK_SHADER).toContain(
      'col=mix(col,support,smoothstep(.61-ds,.61+ds,help)*select(glow,1.,paint.hatch.w>0.));'
    )
    expect(CHALK_SHADER.match(/hatch\.w/g)).toHaveLength(4)
  })

  it('fades the fill, its edge, its contour and its seal together', () => {
    // Both passes take the brighter side, and the payoff leaves both sides to the palette.
    expect(CHALK_SHADER).toContain(
      'fn sideFade()->vec2f{return max(vec2f(paint.marker.w),scene.hair.zw);}'
    )
    expect(CHALK_SHADER.match(/let fades=sideFade\(\);/g)).toHaveLength(2)
    // The gear program keeps how far the athlete has left in the same place, so it reads no sides there.
    expect(CHALK_GEAR_SHADER).toContain('fn sideFade()->vec2f{return vec2f(paint.marker.w);}')
    expect(CHALK_GEAR_SHADER).toContain(
      'out.gone=select(scene.hair.z,scene.hair.y,v.joints.x==57u);'
    )
    expect(CHALK_SHADER).toContain(
      'let fade=min(fades.x,fades.y);\n let glow=1.-clamp(fade,0.,1.);'
    )
    expect(CHALK_SHADER).toContain('let glow=1.-clamp(min(fades.x,fades.y),0.,1.);')
    expect(CHALK_SHADER).toContain('col=mix(col,mix(band,tint,inside),line*glow);')
    expect(CHALK_SHADER).toContain(
      'if(inside>.86){if(glow>=.999){material=8.;}else if(material<3.5){material=10.+material;}}'
    )
    expect(CHALK_SHADER).toContain('let fadeEdge=1.-smoothstep(0.,.85,glow);')
    expect(CHALK_SHADER).toContain(
      'if(activeCount>0. && muscle<.5 && !(baseMat==3. && activeCount>=3.)){'
    )
    expect(CHALK_SHADER).toContain('min(1.,activeCount*.77)*contour')
    expect(CHALK_SHADER).toContain(
      'if(activeCount>=6. && (baseMat==3. || mat==8. || isFade) && coverage==1.){shaded=mix(shaded,paint.marker.rgb,contour);}'
    )
  })
})
