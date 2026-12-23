# Training days

An athlete changes the days they train from Profile (#266, `docs/profile-progression/TRAINING_DAYS.md`). One sheet shows the seven days, the workout and date each chosen day gets in the first new week, and what the change does to the week and the phase, updated on every tap. Finished workouts and the current week stay as they are.

## Sub-features

- `training-days-row`: the Training days row on Profile names the days ("Your plan schedules 3 workouts a week: Mon, Wed and Fri."). Its one action is **Change days**. A change that hasn't started shows on the row ("4 a week from Dec 28") and in the open row ("New days start Mon, Dec 28: …"). After a save the open row also lists every workout that isn't on its regular date; that list lasts until the app closes, the start date stays until the change begins.
- `training-days-choose`: `TrainingDaysSheet` (`training-days-sheet`). Rows start on the weekday the first new week starts, so dates only run down. A day is one button labelled with its workout, its date and how it changed ("Friday, Upper Body A, Jan 1, was Wednesday"). The last day stays on and a note says why. **Save** names the days ("Save Mon, Fri", "Save 5 days", "Save every day") and is off until something changed.
- `training-days-question`: a workout the athlete moved or swapped that the new days have no place for gets one question a week, soonest first: **Keep my change** or **Follow the new days**, each with the workouts it changes. Save is off until every week is answered. An answer can be changed; the questions after it are asked again. While a choice loads, answers are not taken, because the question may no longer apply. The sheet scrolls to a question one second after the last tap, so no day moves away under a finger. For the same reason the seven days stay hidden until the server says which one comes first.
- `training-days-save`: the save sends back the preview's fingerprint. If the plan changed since, nothing is saved, the sheet says so and shows the new dates. A failed save keeps the sheet and the choice, says the days have not changed, and offers **Try again**. Cancel changes nothing. Closing during a save lets it finish; Profile says so if it fails. A save that takes longer than five seconds says it is still saving, in the sheet or on Profile.
- `training-days-check-in`: in a phase's last week the days start with the next phase, after the check-in, and no date is shown.
- `training-days-large-text`: with large text or on a short phone one sentence replaces the two totals above Save.

## How to get to it (user POV)

Profile, tap **Training days**, tap **Change days**.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.

- `node scripts/verify/run.mjs all training-days` creates an `onboarded` persona, runs `.maestro/web/training-days.yaml`, and deletes the persona.
- The persona trains all seven days and starts today, so its first new week is week 2. The journey cancels once, then goes down to Monday, Wednesday and Friday, saves, and checks the row on Profile, today's workout on Today, and week 2 in Program, which has only the three new days.
- **Proof.** `03-three-days.png` shows the choice, `04-saved.png` Profile after it, `06-program-week-2.png` the new days in Program.

## Gotchas

- The list and Save's order start on the weekday the run happens on, so match the three days in any order.
- The question, a failed or hanging save, a stale plan, a new day starting while the sheet is open, the last week and large text are covered by `app/__tests__/profile-training-days.test.tsx` on the server's own calculation; the words by `lib/__tests__/trainingDaysSheet.test.ts`.
- The dates themselves are the server's: `convex/__tests__/trainingDaysChange.test.ts`.
