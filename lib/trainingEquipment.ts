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
/** Home with nothing ticked: every lift gets its bodyweight version. */
export const BODYWEIGHT_SETUP: EquipmentSetup = { mode: 'home', gear: [] }

/** The three setups an athlete picks from. Bodyweight is Home with no gear. */
export type EquipmentPreset = 'gym' | 'home' | 'bodyweight'

export function presetOf(setup: EquipmentSetup): EquipmentPreset {
  if (setup.mode === 'gym') return 'gym'
  return setup.gear.length > 0 ? 'home' : 'bodyweight'
}

export const PRESET_LABELS: Record<EquipmentPreset, string> = {
  gym: 'Gym',
  home: 'Home',
  bodyweight: 'Bodyweight',
}

/** "Gym", "Home" or "Bodyweight". */
export function setupLabel(setup: EquipmentSetup): string {
  return PRESET_LABELS[presetOf(setup)]
}

/** What a running workout names beside Exit: Home or Bodyweight, nothing at the gym. */
export function lockedSetupLabel(setup: EquipmentSetup | null | undefined): string | undefined {
  return setup && setup.mode === 'home' ? setupLabel(setup) : undefined
}

/** Old programs default to the gym. At home, an empty list means bodyweight only. */
export function normalizeEquipmentSetup(raw: unknown): EquipmentSetup {
  if (!raw || typeof raw !== 'object' || !('mode' in raw) || raw.mode !== 'home') {
    return GYM_SETUP
  }
  if (!('gear' in raw) || !Array.isArray(raw.gear)) return GYM_SETUP
  const gear = raw.gear
  return { mode: 'home', gear: HOME_GEAR.filter((item) => gear.includes(item)) }
}
