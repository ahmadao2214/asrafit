import { GYM_SETUP, HOME_GEAR, normalizeEquipmentSetup } from '../trainingEquipment'

describe('normalizeEquipmentSetup', () => {
  it('uses an empty gym for legacy, malformed and gym setups', () => {
    expect(GYM_SETUP).toEqual({ mode: 'gym', gear: [] })
    for (const raw of [
      undefined,
      null,
      false,
      'home',
      {},
      { mode: 'other', gear: ['band'] },
      { mode: 'home', gear: 'bench' },
      { mode: 'gym', gear: ['kettlebell'] },
    ]) {
      expect(normalizeEquipmentSetup(raw)).toEqual(GYM_SETUP)
    }
  })

  it('keeps bodyweight alone and canonicalizes the supported gear choices', () => {
    const home = { mode: 'home', gear: [] }
    expect(normalizeEquipmentSetup(home)).toEqual(home)
    expect(normalizeEquipmentSetup({ mode: 'home', gear: ['unknown', 0] })).toEqual(home)
    const gear = ['pull_up_bar', 'band', 'bad', 'band', 'bench', 'kettlebell', 'dumbbell', null]
    expect(normalizeEquipmentSetup({ mode: 'home', gear, extra: true })).toEqual({
      mode: 'home',
      gear: ['dumbbell', 'band', 'bench', 'kettlebell', 'pull_up_bar'],
    })
    expect(gear).toHaveLength(8)
    expect(HOME_GEAR).toEqual([
      'dumbbell',
      'band',
      'bench',
      'kettlebell',
      'pull_up_bar',
      'box',
      'medicine_ball',
      'suspension_trainer',
    ])
  })
})
