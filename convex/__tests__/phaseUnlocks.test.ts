import { phaseAt } from '../phaseUnlocks'

/** The phase at each time, for a program whose check-ins fell on these. */
const phasesAt = (program: Parameters<typeof phaseAt>[0], times: number[]) =>
  times.map((at) => phaseAt(program, at))

describe('phaseAt', () => {
  it('follows the check-ins of a first cycle, a repeated phase included', () => {
    expect(phasesAt({ currentPhase: 'GPP', phaseStartDate: 100 }, [50, 100])).toEqual([
      'GPP',
      'GPP',
    ])
    // Train from 200, repeated from 300, then Sharpen from 400
    const train = { currentPhase: 'SPP' as const, phaseStartDate: 300, sppUnlockedAt: 200 }
    expect(phasesAt(train, [199, 200, 300])).toEqual(['GPP', 'SPP', 'SPP'])
    const sharpen = {
      ...train,
      currentPhase: 'SSP' as const,
      phaseStartDate: 400,
      sspUnlockedAt: 400,
    }
    expect(phasesAt(sharpen, [199, 399, 400])).toEqual(['GPP', 'SPP', 'SSP'])
  })

  it("says nothing about a time that may belong to the cycle before Sharpen's check-in", () => {
    // A new cycle from 500, which clears the unlocks, then its Train from 600
    const build = {
      currentPhase: 'GPP' as const,
      phaseStartDate: 500,
      sspReassessmentCompletedAt: 500,
    }
    expect(phasesAt(build, [450, 500])).toEqual([undefined, 'GPP'])
    const train = {
      ...build,
      currentPhase: 'SPP' as const,
      phaseStartDate: 600,
      sppUnlockedAt: 600,
    }
    expect(phasesAt(train, [450, 550, 600])).toEqual([undefined, 'GPP', 'SPP'])
    // Sharpen from 400, repeated from 500: before Train, the cycle isn't known
    const repeated = {
      currentPhase: 'SSP' as const,
      phaseStartDate: 500,
      sppUnlockedAt: 200,
      sspUnlockedAt: 400,
      sspReassessmentCompletedAt: 500,
    }
    expect(phasesAt(repeated, [100, 300, 450, 500])).toEqual([undefined, 'SPP', 'SSP', 'SSP'])
  })
})
