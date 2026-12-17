/**
 * The optional gender an athlete can add to their profile (#293). It is shown
 * on Profile and nowhere else: no prescription, eligibility check, analytics
 * event or assistant response may read it. Pure, so the copy is testable.
 */
export type Gender = 'girl_woman' | 'boy_man' | 'nonbinary' | 'another_gender'

/** What the athlete can tap. Declining is never stored: it clears the value. */
export type GenderAnswer = Gender | 'prefer_not_to_say'

export const GENDER_CHOICES: readonly { value: GenderAnswer; label: string }[] = [
  { value: 'girl_woman', label: 'Girl or woman' },
  { value: 'boy_man', label: 'Boy or man' },
  { value: 'nonbinary', label: 'Nonbinary' },
  { value: 'another_gender', label: 'Another gender' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
]

export const GENDER_REASON =
  "You can add your gender to your private profile. It won't change your training plan."

export function genderLabel(answer: GenderAnswer): string {
  return GENDER_CHOICES.find((choice) => choice.value === answer)!.label
}

/** The value to save: `null` clears it. */
export function genderToSave(answer: GenderAnswer): Gender | null {
  return answer === 'prefer_not_to_say' ? null : answer
}
