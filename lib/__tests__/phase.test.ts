import * as phase from '../phase'
import { PHASES } from '../phase'

describe('phase glossary', () => {
  it('keeps the stored codes', () => {
    expect(PHASES).toEqual(['GPP', 'SPP', 'SSP'])
  })
})

describe('phase colours (issue #210)', () => {
  it('are gone: the module exports the codes only', () => {
    expect(Object.keys(phase)).toEqual(['PHASES'])
  })
})
