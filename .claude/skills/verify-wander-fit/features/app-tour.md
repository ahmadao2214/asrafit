# App tour

The tour opens by itself, once, the first time a new athlete sees their saved plan on Program. Anyone can replay the four stops from Profile.

## Sub-features

- `app-tour-auto` opens the first stop on Program a moment after the plan shows. Leaving before then keeps it for the next visit to Program. Once opened, it never opens by itself again on any device. Accounts from before the tour never get it.
- `app-tour-replay` opens the saved week from Profile. Back crosses from Today to Program.
- `app-tour-targets` shows one short hint by each live target. The outline settles once per stop and stays still with Reduce Motion. Each action names the next tab. A rest day with no upcoming workout highlights the rest heading. History with only unfinished workouts highlights the summary.
- `app-tour-done` returns to Today without opening a report or starting a workout.

## How to get to it (user POV)

Save a first plan and wait on Program, or choose Replay app tour under Settings in Profile. Follow the named buttons or exit early with Skip. At the last stop, Skip stays on Profile and Go to Today ends the tour on Today.

## Driving it with Maestro

Preconditions: Doctor passes and the E2E deployment has the tour functions and generated templates.

Run `node scripts/verify/run.mjs all first-run app-tour`. First Run checks that the tour opens by itself, Skip, and that it stays closed on the next visit. The replay journey checks all four stops and returns to an idle Today. Review the screenshots in `e2e-artifacts/app-tour/web/`.

## Gotchas

Active or paused workouts take priority. On rest days the tour highlights the next scheduled workout when available. A finished History row replaces the empty heading after a session is logged. Profile keeps its own private reporting row. The hints contain no reporting button.
