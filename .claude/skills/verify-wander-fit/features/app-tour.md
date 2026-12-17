# App tour

The [First Run](./first-run.md) journey checks the automatic offer and Skip. This journey uses a returning athlete to check replay and completion.

## Sub-features

- `app-tour-replay` opens the saved week from Profile. Back crosses from Today to Program.
- `app-tour-targets` highlights a workout, the season slider, Modify your schedule, the workout title, Start Workout, empty History, replay and Report a bug.
- `app-tour-done` returns control to Profile with the report sheet closed. Revisiting Program leaves the tour dismissed. Today still offers Start Workout.

## How to get to it (user POV)

Sign in and open Profile. Scroll to Settings and choose Replay app tour. Use Next and Back to visit each control. Skip closes the tour from any step. Done closes it on the Report a bug row.

## Driving it with Maestro

Preconditions: Doctor passes and the E2E deployment has the tour functions and generated templates.

Run `node scripts/verify/run.mjs all app-tour` for the onboarded persona. The web entry runs `.maestro/journeys/app-tour.yaml`. Review `01-returning-today` through `11-report-from-tour` in `e2e-artifacts/app-tour/web/`. Run `node scripts/verify/run.mjs all first-run` to check a new account.

## Gotchas

The tour waits for the current session query and yields to Resume. On rest days it highlights the next scheduled workout and skips Start Workout. A completed History row replaces the empty heading after a session is logged. The automated replay uses an athlete with a scheduled workout and no history. Check the other states separately in the simulator.

The bug button inside a hint dismisses the tour and opens a private report for that screen. The workout and report controls stay visible but the tour intercepts touches.
