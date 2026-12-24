import type { Pen } from '../boardInk'
import { BumpPlay, bumpCenter } from '../finish/bump'
import { drawAthleteFist, drawCoachFist } from '../finish/bumpArt'
import { ChalkDust } from '../finish/dust'
import { finishScale, type FinishRoom } from '../finish/play'
import { FINISH_COLORS } from '../finish/shapes'
import { SKIN_TONES, skinToneHexes } from '../exerciseFigure/skinTone'

const PHONE: FinishRoom = { width: 390, height: 610, wordsHeight: 150, wordsLeft: 16 }
const FRAME = 1 / 60

/** Plays on for this many seconds. False once it has come to rest. */
function run(play: BumpPlay, seconds: number): boolean {
  let moving = true
  for (let t = 0; t < seconds - 1e-9; t += FRAME) moving = play.advance(FRAME)
  return moving
}
const bump = (room = PHONE) => {
  const onHit = jest.fn()
  return { onHit, play: new BumpPlay(room, 400, { onHit }) }
}
const tap = (play: BumpPlay, id = 1) => {
  play.down(id, 100, 100, 0)
  play.up(id)
}
const place = (play: BumpPlay, name: string) => {
  const { x = 0, y = 0 } = play.layers().find((layer) => layer.name === name)!
  return { x, y }
}
/** Where every part is, for comparing two pictures. */
const picture = (play: BumpPlay) => play.layers().map(({ draw: _, ...where }) => where)
/** How far the two fists are from touching, in points. */
const gap = (play: BumpPlay) => {
  const [mine, coach] = [place(play, 'athlete'), place(play, 'coach')]
  return Math.hypot(mine.x - coach.x, mine.y - coach.y)
}
const grains = (dust: ChalkDust) => {
  let count = 0
  dust.eachGrain(() => count++)
  return count
}

describe('the bump', () => {
  it('waits, swings, hits once about two seconds in, then comes to rest', () => {
    const { play, onHit } = bump()
    run(play, 1.6)
    expect(play.current).toBe('waiting')
    expect(gap(play)).toBeGreaterThan(200)
    expect(onHit).not.toHaveBeenCalled()
    run(play, 0.7)
    expect(play.current).toBe('met')
    expect(onHit).toHaveBeenCalledTimes(1)
    expect(grains(play.dust)).toBeGreaterThan(100)
    // The chalk fades, and then no more frames are asked for
    expect(run(play, 12)).toBe(false)
    expect(grains(play.dust)).toBe(0)
    expect(gap(play)).toBeLessThan(10)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('shows the burst and the chalk on the knuckles only once they have met', () => {
    const { play } = bump()
    run(play, 1)
    expect(play.layers().map((layer) => layer.name)).toEqual(['coach', 'athlete'])
    run(play, 1.5)
    expect(play.layers().map((layer) => layer.name)).toEqual([
      'burst',
      'coach',
      'athlete',
      'knuckles',
    ])
  })

  it('swings at once for an athlete who taps before it starts', () => {
    const { play, onHit } = bump()
    run(play, 0.2)
    tap(play)
    run(play, 0.5)
    expect(onHit).toHaveBeenCalledTimes(1)
    // The first swing was only brought forward: it isn't played again
    run(play, 3)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('bumps again on every tap, with more chalk left on the knuckles the second time', () => {
    const { play, onHit } = bump()
    expect(play.knuckleChalk).toBe(0)
    run(play, 3)
    const once = play.knuckleChalk
    for (const hits of [2, 3]) {
      tap(play)
      run(play, 1)
      expect(onHit).toHaveBeenCalledTimes(hits)
    }
    expect(play.knuckleChalk).toBeGreaterThan(once)
  })

  it('ignores taps in the middle of a swing or right after a hit', () => {
    const { play, onHit } = bump()
    tap(play)
    run(play, 0.2)
    tap(play)
    run(play, 0.25)
    expect(play.current).toBe('met')
    tap(play)
    expect(play.current).toBe('met')
    run(play, 2)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('never jumps between one step and the next', () => {
    const { play } = bump()
    run(play, 3)
    tap(play)
    let last = gap(play)
    let furthest = 0
    let biggestStep = 0
    for (let i = 0; i < 60; i++) {
      play.advance(FRAME)
      biggestStep = Math.max(biggestStep, Math.abs(gap(play) - last))
      last = gap(play)
      furthest = Math.max(furthest, last)
    }
    // It draws well back, and the fastest frame of the swing is a fraction of that
    expect(furthest).toBeGreaterThan(120)
    expect(biggestStep).toBeLessThan(furthest / 4)
  })

  it('starts the swing from wherever the coach is, for the earliest tap too', () => {
    const { play } = bump()
    run(play, 0.1)
    const before = place(play, 'coach')
    tap(play)
    play.advance(FRAME)
    const after = place(play, 'coach')
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(5)
  })

  it('wipes the chalk near a finger, and a wipe is no tap', () => {
    const { play, onHit } = bump()
    run(play, 3)
    const { dust } = play
    const before = Array.from(dust.x)
    const still = new BumpPlay(PHONE, 400)
    run(still, 3)
    const { x, y } = bumpCenter(PHONE)
    play.down(1, x, y, 0)
    play.move(1, x + 40, y, 16)
    play.up(1)
    play.advance(FRAME)
    still.advance(FRAME)
    const moved = before.filter((_, i) => Math.abs(dust.x[i] - still.dust.x[i]) > 0.5).length
    expect(moved).toBeGreaterThan(0)
    expect(moved).toBeLessThan(before.length / 2)
    run(play, 1)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('follows one finger: a second one, or a touch the system took, never taps', () => {
    const { play, onHit } = bump()
    run(play, 3)
    play.down(1, 100, 100, 0)
    tap(play, 2)
    play.cancel()
    play.up(1)
    run(play, 1)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('goes straight to the finished picture for Reduce Motion, with no hit to feel', () => {
    const { play, onHit } = bump()
    play.finish()
    expect(play.current).toBe('met')
    expect(gap(play)).toBeLessThan(10)
    expect(grains(play.dust)).toBeGreaterThan(100)
    const before = [picture(play), Array.from(play.dust.x)]
    // Drawn again, such as in another color scheme, it is the same picture
    play.finish()
    expect([picture(play), Array.from(play.dust.x)]).toEqual(before)
    expect(onHit).not.toHaveBeenCalled()
  })
})

describe('where the bump sits', () => {
  it('fills a phone, and shrinks to fit a short window', () => {
    expect(finishScale(PHONE)).toBe(1)
    expect(finishScale({ width: 740, height: 200 })).toBeCloseTo(200 / 610)
  })

  it('meets in the middle, but further left where the arm would run behind the words', () => {
    expect(bumpCenter(PHONE).x).toBe(195)
    expect(bumpCenter({ width: 320, height: 420, wordsHeight: 150, wordsLeft: 16 }).x).toBe(160)
    expect(
      bumpCenter({ width: 1280, height: 560, wordsHeight: 150, wordsLeft: 380 }).x
    ).toBeLessThan(640)
  })

  it('moves up smoothly when a line appears below, and takes the chalk with it', () => {
    const { play } = bump()
    run(play, 3)
    const y = place(play, 'coach').y
    const chalk = play.dust.y[0]
    play.resize({ ...PHONE, height: 560 })
    play.advance(FRAME)
    const first = y - place(play, 'coach').y
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(10)
    expect(play.dust.y[0]).toBeLessThan(chalk)
    run(play, 12)
    expect(y - place(play, 'coach').y).toBeCloseTo(y - bumpCenter({ ...PHONE, height: 560 }).y, 0)
    // It rests there too
    expect(play.advance(FRAME)).toBe(false)
  })

  it('still comes to rest when it is told the same size again', () => {
    const { play } = bump()
    run(play, 3)
    play.resize({ ...PHONE })
    expect(run(play, 12)).toBe(false)
  })

  it('starts from the new size at once when the phone turns', () => {
    const { play } = bump()
    play.finish()
    const turned: FinishRoom = { width: 740, height: 200, wordsHeight: 150, wordsLeft: 110 }
    play.resize(turned)
    expect(play.scale).toBe(finishScale(turned))
  })
})

describe('the chalk', () => {
  it('throws less for a phone that cannot keep up, now and next time', () => {
    const dust = new ChalkDust(600)
    dust.burst(0, 0, 0, 1)
    dust.step(FRAME)
    const full = grains(dust)
    dust.thin()
    expect(grains(dust)).toBeLessThan(full * 0.7)
    while (dust.step(0.1));
    dust.burst(0, 0, 0, 1)
    dust.step(FRAME)
    expect(grains(dust)).toBeLessThan(full * 0.75)
  })

  it('gets cheaper every time it is thinned, but never runs out of chalk', () => {
    const dust = new ChalkDust(600)
    dust.burst(0, 0, 0, 1)
    dust.step(FRAME)
    const full = grains(dust)
    dust.thin()
    const once = grains(dust)
    dust.thin()
    expect(grains(dust)).toBeLessThan(once * 0.75)
    for (let i = 0; i < 20; i++) dust.thin()
    expect(grains(dust)).toBeGreaterThan(full / 5)
    while (dust.step(0.1));
    dust.burst(0, 0, 0, 1)
    dust.step(FRAME)
    expect(grains(dust)).toBeGreaterThan(full / 5)
  })

  it('stays within its room however often it is bumped', () => {
    const dust = new ChalkDust(300)
    for (let i = 0; i < 12; i++) {
      dust.burst(0, 0, 0, 1)
      dust.step(FRAME)
    }
    expect(grains(dust)).toBeLessThanOrEqual(dust.x.length)
    expect(Array.from(dust.x).every(Number.isFinite)).toBe(true)
  })
})

describe('what the fists are drawn in', () => {
  /** The colors a drawing fills with. */
  const fills = (draw: (pen: Pen) => void) => {
    const used = new Set<string>()
    draw(
      new Proxy({} as Pen, {
        get: () => () => {},
        set: (_pen, key, value) => {
          if (key === 'fillStyle') used.add(value)
          return true
        },
      })
    )
    return used
  }

  it.each(SKIN_TONES)('draws the athlete in skin tone %s on both boards', (tone) => {
    for (const scheme of ['chalkboard', 'whiteboard'] as const) {
      const used = fills((pen) => drawAthleteFist(pen, scheme, tone))
      expect(skinToneHexes(tone).filter((hex) => !used.has(hex))).toEqual([])
    }
  })

  // Dark marker splatter read as blood, so the whiteboard gets chalk too
  it('keeps the coach and the dust pale on the whiteboard', () => {
    const used = fills((pen) => drawCoachFist(pen, 'whiteboard'))
    const { dust } = FINISH_COLORS.whiteboard
    expect(used.size).toBeGreaterThan(1)
    const dark = [...used, ...dust].filter((hex) => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
      return Math.min(r, g, b) < 0x80 || Math.max(r, g, b) - Math.min(r, g, b) > 0x24
    })
    expect(dark).toEqual([])
  })
})
