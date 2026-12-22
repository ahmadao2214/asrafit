# Equipment for one workout

The equipment persona uses the generated Moderate Football workout in GPP week 1, day 1. Its saved default is Gym. Only this test account can use the unreviewed Back Squat to Bodyweight Squat pairing.

## Sub-features

- `workout-equipment` is a segmented choice right under the meta line, in equal thirds so Home sits in the middle: `workout-equipment-gym`, `-home` and `-bodyweight`. Choosing moves no label; the chosen segment's stroke is `-<preset>-stroke`. Bodyweight is stored as Home with nothing checked. Home folds its gear behind a "Home gear" row (`workout-equipment-gear`) that names what is ticked; with nothing saved yet, tapping Home opens the list. Folding the list with nothing ticked selects Bodyweight, so the row never reads "None". Leaving Home and coming back restores the ticks. The checkboxes sit in fixed-width cells, so every row shares the same column starts, an incomplete last row included (#419); narrow screens and large text get fewer columns and labels wrap rather than clip. The checkboxes list only the gear this workout's lifts or their replacements can use (of dumbbells, bands, bench, kettlebells, pull-up bar, box, medicine ball, suspension straps). They decide which replacement each gear-dependent lift gets (`HOME_SWAPS`, best guess pending Greg's review). The equipment persona uses the fixed `TEST_SWAPS` instead, so this journey doesn't move when the live list does.
- A swapped lift has one control and no caption. `equipment-restore-back_squat` reads "Use Back Squat" on the replacement and "Use Bodyweight Squat" on the restored original.
- Every lift row's line names the gear it needs beyond bodyweight ("Needs trap bar", "50 lb · Needs dumbbells"), or reads Bodyweight; the row's `-supporting` testID carries it. The Needed line under the title is gone. `equipment-skip-trap_bar_deadlift` skips this exercise for today and then reads "Undo skip"; the row's note reads Skipped before Start. Before Start, Restores and Skips belong to the setup they were made under: Gym and back to Bodyweight brings them back, each set of Home gear keeps its own whatever the tick order, and Home with nothing ticked counts as Bodyweight. A new visit starts clean (#376).
- A swapped-in lift opens its sheet like any other, with at least three form tips down to the common fault (#450). `convex/__tests__/templateContent.test.ts` holds that for every exercise a program can prescribe.
- `workout-equipment-locked` shows Bodyweight (or Home) during execution and after resume. Back on the workout page a started workout ends its meta line with "· Bodyweight" (or Gym or Home) and a lock, and the picker is gone (`workout-equipment-locked-detail`); a unit test covers it, since this journey resumes straight into the workout. The first logged set stays with Bodyweight Squat.

## How to get to it (user POV)

On Today, tap the workout title. Tap Home (its gear list opens), fold the list with nothing ticked (Bodyweight is chosen), switch to Gym, then choose Bodyweight. Open Bodyweight Squat, scroll to the form tips and close it. Restore Back Squat, then choose Bodyweight Squat again. Skip Trap Bar Deadlift, switch to Gym and back to Bodyweight, and check it still reads Undo skip. Start Workout, skip warm-up, and open the first Bodyweight Squat set. Add one rep, leave load at zero and tap Log Set in the editor. Pause and exit, then resume from Today and check that the set still reads Bodyweight and Done (#390).

Use [First Run](./first-run.md) or [App settings](./app-settings.md) to change the default for future workouts.

## Driving it with Playwright and Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passes. The E2E deployment has current functions and generated templates. Use a Clerk test instance and a fresh `equipment` persona for each run.

- Web runs `node scripts/verify/run.mjs all workout-equipment`. Playwright drives the shared journey and saves screenshots and a recording under `e2e-artifacts/workout-equipment/web/`.
- Android uses the E2E release APK and `node scripts/verify/android.mjs run workout-equipment`. The native entry signs in with the runner's fresh persona. Evidence goes to `e2e-artifacts/android/workout-equipment/`.
- On a dedicated iOS simulator with an E2E build, create a persona with `node scripts/verify/persona.mjs create --state equipment --json` and sign in with its email and Clerk test code. Start on Today and run `maestro test -e VERIFY_URL=native .maestro/native/workout-equipment.yaml`. Inspect with `node scripts/verify/persona.mjs inspect <email> --json` before `node scripts/verify/run.mjs teardown`.
- Web and Android inspect before cleanup. Require one in-progress Home session with empty gear and an unchanged Gym program. Check each main prescription's source ID against the template and the chosen ID against the saved exercise. The first main lift must change from Back Squat to Bodyweight Squat and have a logged set. The second stays Trap Bar Deadlift with every set skipped.
- Review `01-gym` through `08-resumed` (with `01b-home-gear` for the gear columns, `03b-swap-tips` for the form tips and `07b-set-sheet` for the figure behind the sheet) in both appearances. With VoiceOver or TalkBack, verify the selected setup, original and replacement names, missing gear, skip action, and Bodyweight lock announcement. Check that the current set reads Bodyweight and keeps its logged state after resume.
- On iOS, select Dumbbells and fold Home gear. Check that VoiceOver reads the selection and “collapsed” once. Reopen the row and check that it announces “expanded” once.

## Gotchas

- On Android the journey crops the figure to `07a-figure` before the set sheet opens and compares it after Log Set (`.maestro/native/subflows/_figure-kept.yaml`, #466). It needs animations off, or the pose differs and the check fails. `scripts/verify/android.mjs run` turns them off and puts the device's values back; running the flow with `maestro test` directly does not. A view above a canvas must not switch between flattened and not (`jest/nativeFlattening.ts`).
- The Today Start button bypasses the editable preview. Use the title row.
- Provisioning fails if the seed loses either expected lift or the replacement. Do not edit shared templates or enable fixture pairings for ordinary athletes to get a pass.
- The template includes warm-ups. Main prescription zero belongs to the first main lift, well after template index zero.
- Each choice (Home, Gym, Bodyweight, a restore) loads a new preview, and the whole control is disabled until it arrives: a tap in that window is dropped (#82). The journey waits with `extendedWaitUntil` on the control with `enabled: true` before the next tap; the Playwright runner reads `enabled` from `aria-disabled`. Wait on that, never on a sleep.
- After the workout, the review and History list the lifts actually done (the swaps), not the Gym originals. `convex/__tests__/equipmentSwapReview.test.ts` covers it end to end (preview, start, Execute's log, finish, both reviews, History). The journey doesn't finish the workout, because its persisted inspect expects the session still in progress.
- Maestro can drop characters from email input on iOS. Sign in before running the native flow there. Use a fresh persona for the other appearance.
