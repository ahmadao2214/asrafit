export type IntensityColorToken = '$intensityLow6' | '$intensityMed6' | '$intensityHigh6'

/** The slider's color token for years of experience: low up to 3, medium up to 6, high above. */
export function getExperienceSliderColor(years: number): IntensityColorToken {
  if (years <= 3) return '$intensityLow6'
  if (years <= 6) return '$intensityMed6'
  return '$intensityHigh6'
}

/**
 * A sport name's initials, for a fallback icon: the first letter of its first
 * two words, uppercase. A word that starts with a digit is skipped.
 *
 * @example
 * getSportInitials("Soccer") // "S"
 * getSportInitials("Ice Hockey") // "IH"
 * getSportInitials("Basketball (Women)") // "BW"
 * getSportInitials("Track/Field") // "TF"
 */
export function getSportInitials(name: string): string {
  return name
    .split(/[\s()/]+/)
    .filter((word) => word.length > 0)
    .map((word) => word[0])
    .filter((char) => /[A-Za-z]/.test(char))
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

/**
 * Stable slug for a sport name, used in the sport tile testID
 * (`sport-tile-<slug>`). Lowercase, with every run of other characters
 * collapsed to one hyphen.
 *
 * @example
 * getSportSlug("Basketball") // "basketball"
 * getSportSlug("Track (Sprints/Jumps)") // "track-sprints-jumps"
 */
export function getSportSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
