# App tour

A newly saved Program offers a quick tour without covering the week. A returning athlete can replay the four stops from Profile.

## Sub-features

- `app-tour-offer` leaves Program usable until the athlete chooses Take a quick tour.
- `app-tour-replay` opens the saved week from Profile. Back crosses from Today to Program.
- `app-tour-targets` shows one short hint by each live target. The outline settles once per stop and stays still with Reduce Motion. Each action names the next tab. A rest day with no upcoming workout highlights the rest heading. History with only unfinished workouts highlights the summary.
- `app-tour-done` returns to Today without opening a report or starting a workout.

## How to get to it (user POV)

Choose Take a quick tour on your saved plan or Replay app tour under Settings in Profile. Follow the named buttons or exit early with Skip. At the last stop, Skip stays on Profile and Go to Today ends the tour on Today.

## Driving it with Maestro

Preconditions: Doctor passes and the E2E deployment has the tour functions and generated templates.

Run `node scripts/verify/run.mjs all first-run app-tour`. First Run checks the inline invitation, entry and Skip. The replay journey checks all four stops and returns to an idle Today. Review the screenshots in `e2e-artifacts/app-tour/web/`.

## Gotchas

Active or paused workouts take priority. On rest days the tour highlights the next scheduled workout when available. A finished History row replaces the empty heading after a session is logged. Profile keeps its own private reporting row. The hints contain no reporting button.
