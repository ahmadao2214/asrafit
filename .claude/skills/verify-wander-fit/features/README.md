# AsraFit verification map

This directory is the maintained source for verifying AsraFit on the web export. Read this index, then use the feature file as the recipe.

## Baseline preconditions

- Run `node scripts/verify/run.mjs doctor` and require it to pass.
- Launch with `node scripts/verify/run.mjs launch`. The server binds `127.0.0.1` only.
- Drive with Maestro through `node scripts/verify/run.mjs drive`.
- The export must not contain an app Convex deployment or a Clerk secret. The runner scans for those and stops.
- `node scripts/verify/run.mjs all` runs every flow under `.maestro/web/`, each with its own persona, and fails when `.env.e2e` or `EXPO_PUBLIC_CONVEX_URL_E2E` is missing. The signed-out screen is `node scripts/verify/run.mjs screen`.
- Never drive a dev server that was already running for manual work. This runner serves `dist-verify/` only.

## Driving conventions

- A signed-out launch opens the First Run. Flows that sign in tap `I have an account` first (`.maestro/subflows/_open-sign-in.yaml`).
- Prefer visible text (`Sign in`, `Send code`) over coordinates.
- Treat the commands in each feature file as literal.
- Web entries are thin. The journey and the shared subflows are the steps. The findings on `id:` and subflow headers are in `.maestro/flow-layout.md`.
- Leave proof files in `e2e-artifacts/`. Cleanup removes the server, not the proof.

## Proof and skip reporting

- Capture the action and the screen that follows it.
- Record the feature id with the screenshots.
- If a path is unreachable, report the command and the missing precondition. Do not call a different path verified.

## Features

- [Android Back](./android-back.md) covers Android's Back button closing an open sheet first, then returning from a workout, Settings and Training Science instead of closing the app (#446).
- [Android large text](./android-large-text.md) covers whole letters in the shared text styles on Android above the normal text size (#458).
- [App settings](./app-settings.md) covers saving Training equipment on Profile, opening App settings, choosing and resetting the exercise figure's skin tone, choosing the app's appearance, allowing, declining and turning off assistant access, and the connector setup it reveals.
- [App tour](./app-tour.md) covers replay from App settings, live controls, Back and return to Today. First Run covers the tour opening by itself and Skip.
- [Beta signup](./beta-signup.md) covers the signed-out beta waitlist/signup flow.
- [Feedback](./feedback.md) covers sending a bug, an idea or a rating from the flag and from App settings.
- [First Run](./first-run.md) covers a signed-out athlete answering the intake with the persistent Broadcast Scorebug, seeing the reveal, creating the account with the program, and landing on the Program tab, checked with `persona inspect`.
- [Save your plan on iPad](./save-plan-keyboard.md) covers the keyboard, validation and code entry.
- [Home weights](./home-weights.md) covers the dumbbells and kettlebells an athlete owns, from Profile's Training equipment: the rack, its slide and taps, kilograms, Save, and changing them.
- [Own weights in a workout](./workout-own-weights.md) covers a workout that follows the weights an athlete owns: the weight and range in a row, an exercise changed for a weight that is far too light or too heavy, and Swap back to it.
- [History](./history.md) covers a persona with completed GPP sessions seeing a cross for each by week over the phases, a chosen week's workouts, a picked phase and the lifts they follow.
- [Native launch](./native-launch.md) covers the iOS 27 Release launch/relaunch regression on a dedicated simulator, and the Android sign-in return link (`oauth-return`).
- [Native workout screen scroll](./workout-detail-scroll.md) covers scrolling the workout from a row on Android, without opening it or starting the workout (#407).
- [Native workout reorder](./workout-reorder.md) covers drag-to-reorder on the workout screen and the Execute queue drawer, plus persistence across pause/resume.
- [Offline, slow saves and failed saves](./offline-and-slow-saves.md) covers the offline line, and what Start, Discard, Finish, set saves, Profile sheets and the check-in say when a save is slow or fails (#348).
- [Profile](./profile.md) covers the name, core maxes, Max sheet, the answers that shape training, and the App settings row.
- [Profile experience](./profile-experience.md) covers correcting the training experience answer from Profile: what it changes, the save, and the finished workouts it keeps (#385).
- [Profile position](./profile-position.md) covers saying or changing what an athlete plays from Profile: the drawn field, what the change does, and the finished workouts it keeps (#499).
- [Reassessment](./reassessment.md) covers the three-step check-in, max updates, and automatic advancement to the next phase on Today.
- [Repeated week](./repeated-week.md) covers a multi-week block showing completed prior weeks and the active current week, and starting one week's copy of a repeated workout while the other stays open. It ends in the Drop, and the last workout of week 2 in the Pour.
- [Screen errors](./screen-error.md) covers a screen that fails to load saying so in its own place, trying again, and the way out, with the other tabs still working (#396).
- [What's new](./whats-new.md) covers the list of recent changes, opened from App settings, and the way back.
- [Settings legal](./settings-legal.md) covers Send feedback, Training Science, legal documents and account deletion in App settings.
- [Settings telemetry](./settings-telemetry.md) covers analytics and crash-reporting preferences in App settings.
- [Sign in](./sign-in.md) covers the signed-out welcome screen, signing in via Email code or Google to Today, and signing out from App settings.
- [Signed in with no plan](./signed-in-no-plan.md) covers the First Run opener for a signed-in account with no program: `Use a different account` replaces `I have an account` (#352).
- [Today and Program](./today-program.md) covers the redesigned Today screen, opening Program from the tab bar, the week schedule with Move on unlocked days, month selection, and the system tab bar.
- [Training days](./training-days.md) covers changing training days from Profile: the days and when they start, Save, and the new days on Profile, Today and Program (#266).
- [Workout demo](./workout-demo.md) covers editing and logging the landing page sample workout through its summary.
- [Change a workout](./workout-edit.md) covers its time, sets, rest, swaps, added, removed and moved exercises before Start, and the review after it (#372).
- [Workout equipment](./workout-equipment.md) covers a session-only place to train, its swaps, taking out an exercise nothing can replace, and checking saved exercises after resume.
- [Workout exit and resume](./workout-exit-resume.md) covers X → Exit pausing the session so Today offers Resume with the logged sets intact, and Discard as its own confirmed choice.
- [Workout log and finish](./workout-log-finish.md) covers starting a workout, the redesigned warm-up screen, logging and editing sets, lift info cues, and finishing cleanly back to Today.
- [Workout loop](./workout-loop.md) covers completing a full multi-exercise workout loop end to end (nightly suite).
- [Workout no auto-advance](./workout-no-auto-advance.md) covers finishing an exercise's last set without the screen moving on until Next.
