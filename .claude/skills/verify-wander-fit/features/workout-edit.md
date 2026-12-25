# Change a workout, before and after Start

Issue #372: the workout screen is where an athlete changes today's workout, its time and its exercises, before Start. Once it runs, Edit in the exercise list changes its exercises.

## Sub-features

- `workout-edit-rows`: `WorkoutScreen` (`workout-detail`) lists the exercises with a grip, a picture, the rest and weight, and the sets and reps (`workout-lift-<exercise>-press`; read aloud as `Back Squat. 3 sets of 10 reps. 2 minutes rest. 185 pounds`, with `Set by you` or `Added to fill your time` last). A tap opens the row in place: Sets and Rest (`-sets-less`, `-sets-more`, `-sets-value`, `-rest-…`), Swap, How to and Remove. Reps and weight can't be changed here.
- `workout-edit-time`: the clock under the list (`workout-clock-strip`). Its wheel (`workout-clock-wheel`) spins from 10 to 120 minutes. A tap on the time (`workout-clock-open`, label `45 minutes. Open the clock`) opens the full clock (`workout-clock-full`) with − and + (`workout-clock-less`, `workout-clock-more`) and typing (`workout-clock-type`, `workout-clock-field`, `workout-clock-done`). A tap in the list closes it and still does what it does. The time shows to the nearest 5, except a typed number the workout can meet.
- `workout-edit-overtime`: with more time the app first adds sets and rest, then exercises, whose sets stand in the overtime colour. At 90 minutes the clock says OVERTIME (`workout-clock-overtime`). With less time those leave again. One the athlete changed is theirs: it stays, with a thin outline.
- `workout-edit-swap-add`: `workout-add` and a row's Swap open the picker (`workout-picker`): a few good picks with the minutes each costs, a search (`workout-picker-search`) and seven groups.
- `workout-edit-place`: where they train (`workout-place-open`). See [Workout equipment](./workout-equipment.md).
- `workout-edit-undo`: Undo (`workout-undo`) takes back one change, and a run of taps on one thing is one change. Reset to plan (`workout-reset`) shows after two.
- `workout-edit-kept`: every change is kept on the phone at once and saved to the account. Leaving and coming back, another phone, and Start on Today all have it. The review shows the workout as it was done, without what was taken out. If another phone already started the workout, Start opens it as it runs and says that the changes made here aren't in it.
- `workout-edit-repeat`: Do workout again (`workout-review-again`) opens on the plan every time. What a repeat changes goes with its Start and is neither saved nor kept for the next one.
- `workout-edit-started`: Edit (`execute-queue-edit`) in the exercise list of a running workout opens the same rows (`execute-edit`), without the clock, the grips and How to. Nothing is sent until Done (`execute-edit-done`), which goes back to the list. An exercise with a logged set can't be swapped or removed: Skip remaining sets (`-skip-rest`) skips its open sets at once, and the row stays, ticked, with `Last 2 skipped`. After five seconds of saving the button reads Back to workout; after a failure it reads Try again, with Discard (`execute-edit-discard`) beside the note.

## How to get to it (user POV)

On Today, tap the workout's title. Spin the time or tap it, tap an exercise to change it, hold a grip to move it, or add one. Tap Start Workout there or on Today. While training, open the exercise list at the edge of the screen and tap Edit.

## Driving it with Playwright and Maestro

Preconditions: the current app and E2E backend, and a fresh `equipment` persona on Today. The runner creates it.

- `node scripts/verify/run.mjs all workout-edit` runs `.maestro/web/workout-edit.yaml` with the `equipment` persona, whose first workout is always the same. It types 90, waits for the exercises that join, gives Side Plank Hip Dip a fourth set, types 45, and checks that it stayed while the others left. Then it removes Walking Lunge, swaps Back Squat and takes that back, adds Dead Bug, goes back to Today, starts from there, logs one set, takes Side Plank Hip Dip out through Edit, logs everything and finds the changed workout in History.
- Screenshots `01-as-planned` to `13-review`. In `03-overtime` the joined exercises and the clock wear the overtime colour. In `05-the-changed-one-stays` the changed one has an outline instead.
- The drag can't be driven by Maestro: see [Native workout reorder](./workout-reorder.md).

## Gotchas

- An exercise's id in the list is its slug, and a swap changes it.
- The numbers in the flow come from the dose rules (`convex/intensityScaling.ts`) and the fitting rules (`lib/workoutFit.ts`). If either changes, work them out again: `lib/__tests__/workoutDraft.test.ts` has the same steps on fixed workouts.
- Rows glide and fade on the web too. Reanimated's `entering` keyframes take a view out of the layout in a browser once they end, so arrivals use `Arrive.tsx`. Reduce Motion hides that whole class of bug: check a spin and a drag with motion on.
- A started workout's rows are named by position, and positions never move: `convex/sessionEdits.ts` only adds rows at the end or marks one `dropped`. The log and a second phone's saves are matched by it (`lib/sessionEdit.ts`).
- Unit coverage: `lib/__tests__/workout{Draft,Fit,ScreenState,ScreenText,Editing}.test.ts`, `lib/__tests__/draftSync.test.ts`, `convex/__tests__/workoutDrafts.test.ts` and `app/__tests__/workout.test.tsx`. After Start: `lib/__tests__/{sessionEdit,rowsEditing}.test.ts`, `convex/__tests__/sessionEdits.test.ts` and `app/__tests__/workout-edit-started.test.tsx`.
