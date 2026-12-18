import * as boards from '../../lib/sportBoards'
import * as slots from '../../lib/drawingSlots'
import { boardSourceFiles, checkSources, checkSpec, runChecks } from './check.mjs'

const basketball = boards.BOARD_SPECS.basketball
const swimming = boards.BOARD_SPECS.swimming

describe('boards check', () => {
  it('passes every registered board across every seeded sport', () => {
    const { specs, variants, problems } = runChecks(boards, slots, boardSourceFiles())
    expect(problems).toEqual([])
    expect([specs, variants]).toEqual([Object.keys(slots.SPORT_BOARDS).length, 9])
  })

  it('catches a line off the 340×700 board', () => {
    const spec = { ...basketball, lines: [...basketball.lines, { d: 'M12 64 H360' }] }
    expect(checkSpec(spec, boards, slots).join('\n')).toMatch(/leaves 0 0 340 700/)
  })

  it('catches a board that breaks SLOT_TABLE', () => {
    const spec = { ...swimming, finish: 'scoring' }
    expect(checkSpec(spec, boards, slots).join('\n')).toMatch(/finish slot is line/)
    const noBall = { ...basketball, ballProp: undefined }
    expect(checkSpec(noBall, boards, slots).join('\n')).toMatch(/ball sport with no ball prop/)
  })

  it('catches a broken route', () => {
    const legs = ['M58 394 Q26 316 66 232', 'M80 232 Q150 318 254 268', 'M254 268 Q302 214 214 172']
    const spec = { ...basketball, route: { ...basketball.route, legs } }
    expect(checkSpec(spec, boards, slots).join('\n')).toMatch(/leg 1 ends at/)
  })

  it('catches a ball prop with no radius', () => {
    const prop = { ...basketball.ballProp, r: 0 }
    expect(checkSpec({ ...basketball, ballProp: prop }, boards, slots).join('\n')).toMatch(
      /ball prop has no radius/
    )
  })

  it('catches a play too tall to frame', () => {
    const legs = ['M60 690 V400', 'M60 400 Q170 300 280 400', 'M280 400 V20']
    const spec = { ...basketball, route: { ...basketball.route, legs } }
    expect(checkSpec(spec, boards, slots).join('\n')).toMatch(
      /off the board in the 370×360 frame|does not fit its subject/
    )
  })

  it('catches a multi-subpath FieldLine that sample() would silently truncate', () => {
    const spec = { ...basketball, lines: [...basketball.lines, { d: 'M40 120 H60 M40 140 H60' }] }
    expect(checkSpec(spec, boards, slots).join('\n')).toMatch(/has 2 M subpaths/)
  })

  it('catches a stub leg under 45 units and colliding stage3 day ticks', () => {
    const legs = ['M120 340 L140 310', 'M140 310 L170 290', 'M170 290 L190 270']
    const spec = { ...basketball, route: { ...basketball.route, legs } }
    const report = checkSpec(spec, boards, slots).join('\n')
    expect(report).toMatch(/under the 45-unit minimum/)
    expect(report).toMatch(/stage3 day ticks/)
  })

  it('catches diagonally overlapping stage3 day-tick strokes even when centers are >11 units apart', () => {
    // 45° diagonal route with ~15-unit arc step: consecutive X-tick centers are ~15 units apart,
    // yet their diagonal 10×10 (width 1.6) arms overlap (~0.86 units < 1.6).
    const legs = ['M110 380 L178 312', 'M178 312 L238 252', 'M238 252 L220 190']
    const spec = { ...basketball, route: { ...basketball.route, legs } }
    expect(checkSpec(spec, boards, slots).join('\n')).toMatch(/strokes overlap/)
  })

  it('allows no raw hex, in a sport file or anywhere else', () => {
    const problems = checkSources([
      { file: 'components/board/SportBoard.tsx', text: "const c = '#2563EB'" },
      { file: 'lib/sportBoards/sports/x.ts', text: "name: 'x'\nfill: '#3F8F5A'" },
    ])
    expect(problems).toEqual([
      'components/board/SportBoard.tsx:1: raw colour #2563EB; paint with a sportTheme role',
      'lib/sportBoards/sports/x.ts:2: raw colour #3F8F5A; paint with a sportTheme role',
    ])
  })
})
