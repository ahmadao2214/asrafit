import { skillLevelLabel, type YearsChoice } from './firstRun'

/**
 * What saving `choice` does to a plan at `level`, as the Experience sheet says
 * it before the athlete saves. The level comes from the same rule the server
 * saves by (`changeExperience`), so the sheet can't promise another one.
 */
export function experienceChangePreview(level: string, choice: YearsChoice) {
  const next = skillLevelLabel(choice)
  return next === level
    ? {
        change: `Your plan stays ${level}.`,
        keeps:
          "Sets and reps may change in workouts you haven't started. Everything else stays as it is.",
        action: 'Save',
      }
    : {
        change: `Your plan goes from ${level} to ${next}.`,
        keeps:
          "Workouts you haven't started will change. Finished and open workouts, your maxes and your week stay as they are.",
        action: `Switch to ${next}`,
      }
}
