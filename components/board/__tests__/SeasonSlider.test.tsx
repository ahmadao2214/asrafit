import { contrastRatio } from '../../../lib/contrast'
import { SCHEMES, blendHex } from '../../../lib/sportTokens'
import { RESTING_RAIL, rulerInks } from '../SeasonSlider'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))

describe('SeasonSlider', () => {
  it('keeps the rail of a phase you are not looking at at 3:1 on both boards', () => {
    const faint = SCHEMES.flatMap((scheme) => {
      const ink = rulerInks('soccer', scheme)
      return (['GPP', 'SPP', 'SSP'] as const)
        .map((phase) => {
          const rail = blendHex(ink.phase(phase), ink.board, RESTING_RAIL)
          return { scheme, phase, ratio: contrastRatio(rail, ink.board) }
        })
        .filter(({ ratio }) => ratio < 3)
    })
    expect(faint).toEqual([])
  })
})
