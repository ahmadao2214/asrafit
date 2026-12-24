import { positionChangePreview } from '../positionChange'

const STARTS = 'Starts with your next workout.\nYou keep your week and maxes.'
const STAYS = 'Your plan stays the same.'
const striker = { position: 'striker', categoryId: 5, sportCategoryId: 1 }
const none = { position: null, categoryId: 1, sportCategoryId: 1 }

describe('positionChangePreview', () => {
  it.each([
    ['nothing picked yet', none, undefined, STARTS, null, false],
    ['the one they have', striker, 'striker', STARTS, null, false],
    ['another category', striker, 'defender', STARTS, 'Switch my plan', true],
    ['the same category', none, 'midfielder', STAYS, 'Save', true],
    ['not sure, and never was', none, null, STAYS, 'Keep my plan', false],
    ['not sure any more', striker, null, STARTS, 'Switch my plan', true],
  ])('%s', (_, saved, choice, note, action, saves) => {
    expect(positionChangePreview('soccer', saved, choice)).toEqual({ note, action, saves })
  })

  it('goes by the plan they are on, not the one their position gives now', () => {
    const older = { position: null, categoryId: 2, sportCategoryId: 1 }
    expect(positionChangePreview('soccer', older, 'midfielder').action).toBe('Switch my plan')
  })
})
