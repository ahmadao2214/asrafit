# Workout loop

The app's daily value, end to end (issue #81, PR #125). An onboarded athlete starts today's workout, logs every set of every exercise, finishes, and lands back on Today. The session is saved as completed, the program moves to the next day, and History lists the session.

## Sub-features

- `workout-loop-start`: Today's "Start Workout" (`today-primary`) starts the session and opens it, warm-up first (the workout detail is the scoreboard's title row). It stays disabled until Today knows whether the workout is already done and whether its phase is unlocked. A workout in a locked phase reads only: the detail's preview notice (`today-locked-text`) replaces Start Workout, and the button reads View Workout. Execute opens with `entry=direct`, so Back from the warm-up pauses and returns to Today. If the workout has a warm-up, each phase card's header (`warmup-screen-phase-<n>-toggle`, a checkbox labelled `<phase>, <n> exercises. Mark done.`) ticks that phase off and collapses it (a second tap undoes it), `warmup-screen-progress` reads `<done> of <total> done`, Skip (`warmup-skip`, label `Skip warm-up`) hides once every phase is ticked, and `warmup-skip` skips the rest; the warm-up entries are saved completed and skipped.
- `workout-loop-log-sets`: the filled button (`execute-primary`) reads Log Set while a set of the lift is left, Next Exercise between lifts, and Finish Workout on the last one. Log Set logs the prescribed reps.
- `workout-loop-finish`: Finish Workout opens the finish summary ("Session complete", "Every planned set logged."). Its Done button (`finish-primary`) completes the session, advances the program one day, and returns to Today.
- `workout-loop-history`: History crosses the session off today, lists it, and reads "1 of N this week" and "Your first workout is on the calendar." (`history-supporting`).

## How to get to it (user POV)

- Sign in, tap Start Workout under Today's scoreboard.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`: GPP week 1 day 1, no sessions, and today is a training day. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all workout-loop`. It exits `0` with `- workout-loop: passed`, after the post-run inspect check below, and the persona is deleted.
- **Start.** The journey signs in, taps `id: "today-primary|Start Workout"`, and, if the warm-up shows, ticks its first phase (`id: "warmup-screen-phase-0-toggle|.*Mark done\\."`, index 0), asserts `id: warmup-screen-progress` reads `1 of <n> done`, then taps `id: "warmup-skip|Skip warm-up"`. A one-phase warm-up is fully ticked by then and hides Skip, so the flow taps `id: "warmup-complete|Continue Workout, warm-up .*"` instead. It waits for `id: execute-title` (`01-today`, `02-first-exercise`).
- **Log every set.** It logs each set and advances through the exercises. The Novice persona must see Knee Plank (`02b-knee-plank`). It stops at the Finish Workout button and taps it once.
- **Finish.** It asserts `Every planned set logged.` (`03-complete`), taps `id: "finish-primary|Done"`, waits for `id: today-heading`, and asserts `Session complete` and `Resume Workout` are not visible (`04-today-after`).
- **History.** It taps `History`, waits for `id: history-supporting` and the finished row, and asserts `1 of N this week`, `Your first workout is on the calendar.` and no `Not finished` (`05-history`).
- **Side effect.** After Maestro passes, the runner runs `persona inspect` (`assertWorkoutLoop` in `scripts/verify/run.mjs`). It requires exactly one `completed` session with `mainExercisesNotLogged: 0`, where every prescribed main exercise including substitutions is saved at its position, completed, not skipped, and logs every set the session allocated (at least what its scaling prescribes). The program must be at GPP week 1 day 2.
- **Proof.** `e2e-artifacts/workout-loop/web/<timestamp>/workout-loop/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `e2e-artifacts/workout-loop/web/result.json` with `"status": "passed"`.

## Gotchas

- Web reports an accessibility label as the id when there is one, so every labelled pressable (Start Workout, the phase tick, Skip, Log Set, Done) is matched by testID or label (`.maestro/flow-layout.md`).
- The execute button is pinned under the scroll, so it is always inside the 625px web viewport; the flow needs no swipe.
- The flow takes 4–5 minutes on web: Maestro waits for the page to settle after each of about 20 taps. That put the per-PR web job over its 10-minute budget, so it is nightly-only (`nightlyOnlyFlows` in `scripts/verify/flows.mjs`): pull request runs skip it, and main pushes, the nightly run and local `run.mjs all` keep it.
