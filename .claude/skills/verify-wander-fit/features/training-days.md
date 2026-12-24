# Training days

An athlete changes the days they train from Profile (#266, `docs/profile-progression/TRAINING_DAYS.md`). A short sheet has the seven days, one line that says when new ones start, and Save. Finished workouts and the current week stay as they are.

## Sub-features

- `training-days-row`: the Training days row on Profile opens the sheet with one tap. Its value says a change that hasn't started ("4 a week from Dec 28"). Without a program to change, or while it is paused, the row only states the number.
- `training-days-choose`: `TrainingDaysSheet` (`training-days-sheet`). Seven tiles, Monday first, as in the First Run. The last day stays on. Once the days are different, or a change is waiting, the line (`training-days-sheet-line`) says "Starts Dec 28". **Save** is off until the days are different. **Close** changes nothing. The sheet shows no workouts; Program does.
- `training-days-moves`: a workout the athlete moved or swapped keeps its place when the new days have none for it. The sheet doesn't ask; every save answers the server's questions with `keep`.
- `training-days-save`: the save sends back the preview's fingerprint. Tapped before the preview is here, it goes as soon as it is. If the plan changed since, the save is sent once more as the plan is now; if the start date is not the one on screen, nothing is saved and the sheet says the new date. A failed save keeps the sheet and the choice ("Not saved. Check your connection."). Closing during a save lets it finish: the row says "Saving…", then "Not saved" if it fails, and opens on the choice.
- `training-days-check-in`: in a phase's last week the days start with the next phase, so the line says "Starts after check-in".

## How to get to it (user POV)

Profile, tap **Training days**.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.

- `node scripts/verify/run.mjs all training-days` creates an `onboarded` persona, runs `.maestro/web/training-days.yaml`, and deletes the persona.
- The persona trains all seven days and starts today, so its first new week is week 2. The journey closes the sheet once without saving, then goes down to Monday, Wednesday and Friday, saves, and checks the row on Profile, today's workout on Today, and the week after next in Program, the first whole calendar week on the new days, which has only those three.
- **Proof.** `02-three-days.png` shows the choice, `03-saved.png` Profile after it, `05-program-new-days.png` the new days in Program.

## Gotchas

- A kept move, a failed or hanging save, a changed plan, a new day starting while the sheet is open and the last week are covered by `app/__tests__/profile-training-days.test.tsx` on the server's own calculation; keeping moves in one save by `lib/__tests__/trainingDaysSheet.test.ts`.
- The dates themselves are the server's: `convex/__tests__/trainingDaysChange.test.ts`.
