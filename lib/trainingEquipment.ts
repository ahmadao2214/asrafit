export type EquipmentSetup = { mode: 'gym' | 'home'; gear: string[] }

export const HOME_GEAR = [
  'dumbbell',
  'band',
  'bench',
  'kettlebell',
  'pull_up_bar',
  'box',
  'medicine_ball',
  'suspension_trainer',
] as const
export const GYM_SETUP: EquipmentSetup = { mode: 'gym', gear: [] }

/** Old programs default to the gym. At home, an empty list means bodyweight only. */
export function normalizeEquipmentSetup(raw: unknown): EquipmentSetup {
  if (!raw || typeof raw !== 'object' || !('mode' in raw) || raw.mode !== 'home') {
    return GYM_SETUP
  }
  if (!('gear' in raw) || !Array.isArray(raw.gear)) return GYM_SETUP
  const gear = raw.gear
  return { mode: 'home', gear: HOME_GEAR.filter((item) => gear.includes(item)) }
}
