/**
 * The optional gender an athlete can add to their profile (#293). It is shown
 * on Profile, and it has one other reader: the exercise figure, which draws
 * the female athlete for Female (`athleteForGender` in
 * lib/exerciseFigure/athlete.ts). No prescription, eligibility check, analytics
 * event or assistant response may read it. Pure, so the copy is testable.
 */
export type Gender = 'male' | 'female'

/** What the athlete can tap. Declining is never stored: it clears the value. */
export type GenderAnswer = Gender | 'prefer_not_to_say'

export const GENDER_CHOICES: readonly { value: GenderAnswer; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
]

export const GENDER_REASON =
  "You can add your gender to your private profile. It picks the athlete in your exercise demos and won't change your training plan."

export function genderLabel(answer: GenderAnswer): string {
  return GENDER_CHOICES.find((choice) => choice.value === answer)!.label
}

/** The value to save: `null` clears it. */
export function genderToSave(answer: GenderAnswer): Gender | null {
  return answer === 'prefer_not_to_say' ? null : answer
}
