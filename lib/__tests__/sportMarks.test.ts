import { distance, flattenPath } from '../boardInk'
import { ALL_SPORTS } from '../sportTokens'
import { SPORT_BALLS, SPORT_MARKS, SPORT_MARK_GRID, type SportMarkLayer } from '../sportMarks'

/** Every coordinate in a path, read as x,y pairs. Arc radii and flags are skipped. */
function points(d: string): number[] {
  const out: number[] = []
  for (const [, command, rest] of d.matchAll(/([MLAZ])([^MLAZ]*)/g)) {
    const numbers = (rest.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    if (command === 'A')
      for (let i = 0; i + 6 < numbers.length + 1; i += 7) out.push(numbers[i + 5], numbers[i + 6])
    else out.push(...numbers)
  }
  return out
}

describe('sport marks', () => {
  it('has a mark for every sport and no others', () => {
    expect(Object.keys(SPORT_MARKS).sort()).toEqual([...ALL_SPORTS].sort())
  })

  it.each(ALL_SPORTS)('%s has a body to fill', (slug) => {
    expect(SPORT_MARKS[slug].some((layer) => layer.kind === 'body')).toBe(true)
  })

  it('carries no colour of its own, track included', () => {
    expect(JSON.stringify(SPORT_MARKS).match(/#[0-9a-f]{3,6}\b/i)).toBeNull()
  })

  it('draws track as the stadium oval: the track with the infield cut out, a lane line, and a finish line', () => {
    expect(
      SPORT_MARKS['track-sprints-jumps'].map((layer) => [layer.kind, layer.evenOdd ?? false])
    ).toEqual([
      ['body', true],
      ['seam', false],
      ['seam', false],
    ])
  })

  it.each(ALL_SPORTS)('%s uses only M, L, A, Q, T, H, V and Z', (slug) => {
    expect(
      SPORT_MARKS[slug]
        .filter((layer) => !/^[MLAQTHVZ0-9 .-]+$/.test(layer.d))
        .map((layer) => layer.d)
    ).toEqual([])
  })

  it.each(ALL_SPORTS)('%s stays inside the grid', (slug) => {
    const outside = SPORT_MARKS[slug]
      .filter((layer) => /^[MLAZ0-9 .-]+$/.test(layer.d))
      .flatMap((layer) => points(layer.d))
      .filter((n) => n < 1 || n > SPORT_MARK_GRID - 1)
    expect(outside).toEqual([])
  })

  it('shows cricket as a bat with its ball, and plays with the ball alone', () => {
    const bodies = (layers: readonly SportMarkLayer[]) => layers.filter((l) => l.kind === 'body')
    expect([bodies(SPORT_MARKS.cricket).length, bodies(SPORT_BALLS.cricket!).length]).toEqual([
      2, 1,
    ])
    const [ball] = SPORT_BALLS.cricket!
    // The full round ball a board, the streak and the broken kit scale by its radius.
    expect(ball.d).toBe(SPORT_BALLS.basketball![0].d)
  })

  it('ends every line of the martial arts fist on another line, so none stops short or pokes out', () => {
    const [outline, ...seams] = SPORT_MARKS['martial-arts'].flatMap(({ d }) =>
      flattenPath(d, 0.1).map(({ points }) => points)
    )
    const loose = seams.flatMap((seam) => {
      const others = [outline, ...seams].filter((line) => line !== seam).flat()
      return [seam[0], seam[seam.length - 1]].filter(
        (end) => !others.some((point) => distance(end, point) < 0.2)
      )
    })
    expect(loose).toEqual([])
  })

  it('draws a seam only on a body, so a solid mark never loses a line', () => {
    const loose = ALL_SPORTS.filter((slug) => {
      const layers = SPORT_MARKS[slug]
      const firstBody = layers.findIndex((layer) => layer.kind === 'body')
      return layers.some(
        (layer, i) => (layer.kind === 'seam' || layer.kind === 'patch') && i < firstBody
      )
    })
    expect(loose).toEqual([])
  })
})
