# Equipment for one workout

The equipment persona uses the generated Moderate Football workout in GPP week 1, day 1. Its saved default is Gym. Only this test account can use the unreviewed Back Squat to Bodyweight Squat pairing.

## Sub-features

- Under the exercises, `workout-place-open` says where the athlete trains ("At the gym", "At home", "Bodyweight"; label `Training: At the gym. Change`) and opens a sheet, "Where are you training?" (`workout-place`, Close `workout-place-close`). In it `workout-equipment` is a segmented choice in equal thirds: `workout-equipment-gym`, `-home` and `-bodyweight`. The rows behind the sheet change with every tap. Bodyweight is stored as Home with nothing checked. Home shows its gear checkboxes; leaving Home and coming back restores the ticks. The checkboxes sit in fixed-width cells, so every row shares the same column starts, an incomplete last row included (#419); narrow screens and large text get fewer columns and labels wrap rather than clip. They list only the gear this workout's exercises or their replacements can use, and decide which replacement each one gets (`HOME_SWAPS`, best guess pending Greg's review). The equipment persona uses the fixed `TEST_SWAPS` instead, so this journey doesn't move when the live list does.
- At Home with Dumbbells or Kettlebells ticked, a row for each opens their weights in the same sheet ([Own weights in a workout](./workout-own-weights.md)).
- An exercise with nothing to take its place without the gear stays, and its line says what it needs ("Needs trap bar"). Remove takes it out. Another place is another plan: changes that fit there stay, so Gym and back to Bodyweight keeps it out (#376).
- A swapped-in lift opens its sheet like any other, with at least three form tips down to the common fault (#450). `convex/__tests__/templateContent.test.ts` holds that for every exercise a program can prescribe.
- `workout-equipment-locked` shows Bodyweight (or Home) during execution and after resume. Back on the workout page a started workout can only be read, so the place is gone. The first logged set stays with Bodyweight Squat.

## How to get to it (user POV)

On Today, tap the workout title. Tap At the gym under the exercises, then Home, Gym and Bodyweight, and close the sheet. Open Bodyweight Squat, tap How to, scroll to the form tips and close it. Remove Trap Bar Deadlift, switch to Gym and back to Bodyweight, and check it is still out. Start Workout, skip warm-up, and open the first Bodyweight Squat set. Add one rep, leave load at zero and tap Log Set in the editor. Pause and exit, then resume from Today and check that the set still reads Bodyweight and Done (#390).

Use [First Run](./first-run.md) or [Profile](./profile.md) to change the default for future workouts.

## Driving it with Playwright and Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passes. The E2E deployment has current functions and generated templates. Use a Clerk test instance and a fresh `equipment` persona for each run.

- Web runs `node scripts/verify/run.mjs all workout-equipment`. Playwright drives the shared journey and saves screenshots and a recording under `e2e-artifacts/workout-equipment/web/`.
- Android uses the E2E release APK and `node scripts/verify/android.mjs run workout-equipment`. The native entry signs in with the runner's fresh persona. Evidence goes to `e2e-artifacts/android/workout-equipment/`.
- On a dedicated iOS simulator with an E2E build, create a persona with `node scripts/verify/persona.mjs create --state equipment --json` and sign in with its email and Clerk test code. Start on Today and run `maestro test -e VERIFY_URL=native .maestro/native/workout-equipment.yaml`. Inspect with `node scripts/verify/persona.mjs inspect <email> --json` before `node scripts/verify/run.mjs teardown`.
- Web and Android inspect before cleanup. Require one in-progress Home session with empty gear and an unchanged Gym program. Check each main prescription's source ID against the template and the chosen ID against the saved exercise. The first main lift must change from Back Squat to Bodyweight Squat and have a logged set. The second, Trap Bar Deadlift, must be saved as taken out (`droppedIndices`).
- Review `01-gym` through `08-resumed` (with `01b-home-gear` for the gear columns, `03b-swap-tips` for the form tips and `07b-set-sheet` for the figure behind the sheet) in both appearances. With VoiceOver or TalkBack, verify the selected setup, replacement names, missing gear, Remove, and Bodyweight lock announcement. Check that the current set reads Bodyweight and keeps its logged state after resume.

## Gotchas

- On Android the journey crops the figure to `07a-figure` before the set sheet opens and compares it after Log Set (`.maestro/native/subflows/_figure-kept.yaml`, #466). It needs animations off, or the pose differs and the check fails. `scripts/verify/android.mjs run` turns them off and puts the device's values back; running the flow with `maestro test` directly does not. A view above a canvas must not switch between flattened and not (`jest/nativeFlattening.ts`).
- Start on Today starts the workout as it was last changed. This journey starts from the workout screen.
- Provisioning fails if the seed loses either expected lift or the replacement. Do not edit shared templates or enable fixture pairings for ordinary athletes to get a pass.
- The template includes warm-ups. Main prescription zero belongs to the first main lift, well after template index zero.
- A place opened for the first time loads its plan before the rows change; the sheet shows the choice at once. The journey waits for `workout-place-open` to name the new place, never for a time.
- After the workout, the review and History list the lifts actually done (the swaps), not the Gym originals. `convex/__tests__/equipmentSwapReview.test.ts` covers it end to end (preview, start, Execute's log, finish, both reviews, History). The journey doesn't finish the workout, because its persisted inspect expects the session still in progress.
- Maestro can drop characters from email input on iOS. Sign in before running the native flow there. Use a fresh persona for the other appearance.
