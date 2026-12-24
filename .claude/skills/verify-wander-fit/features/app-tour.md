# App tour

The tour opens by itself, once, the first time a new athlete sees their saved plan on Program. Anyone can replay the four stops from App settings.

## Sub-features

- `app-tour-auto` opens the first stop on Program a moment after the plan shows. Leaving before then keeps it for the next visit to Program. Once opened, it never opens by itself again on any device. Accounts from before the tour never get it.
- `app-tour-replay` opens the saved week from Replay app tour in App settings. Going back to App settings mid-tour closes it. Back crosses from Today to Program.
- `app-tour-targets` shows one short hint by each live target. The outline settles once per stop and stays still with Reduce Motion. Each action names the next tab. A rest day with no upcoming workout highlights the rest heading. History with only unfinished workouts highlights the summary.
- `app-tour-tap-outside` closes the whole tour like Skip, from any stop: a tap on the shade or on the highlighted item. It stays on the current tab and opens nothing. For 0.35 s after that, taps go nowhere, so a double tap opens nothing either. A tap on the card never closes it. Taps that start in the first 0.6 s after a card appears, or while the next tab is loading, do nothing.
- `app-tour-done` returns to Today without opening a report or starting a workout.

## How to get to it (user POV)

Save a first plan and wait on Program, or open App settings from Profile and choose Replay app tour. Follow the named buttons or exit early with Skip or a tap outside the card. At the last stop, Skip stays on Profile and Go to Today ends the tour on Today.

## Driving it with Maestro

Preconditions: Doctor passes and the E2E deployment has the tour functions and generated templates.

Run `node scripts/verify/run.mjs all first-run app-tour`. First Run checks that the tour opens by itself, Skip, and that it stays closed on the next visit. The replay journey checks all four stops and returns to an idle Today. Then it replays the tour and closes it with a tap over the tab bar. Review the screenshots in `e2e-artifacts/app-tour/web/`.

## Gotchas

A script has to wait 0.6 s after a card appears before a tap outside counts. The tap layer (`tour-outside`) is hidden from screen readers, so tap a point instead of an id. Active or paused workouts take priority. On rest days the tour highlights the next scheduled workout when available. A finished History row replaces the empty heading after a session is logged. The last stop is the App settings row on Profile; its hint says Training Science and feedback are there. The hints contain no buttons of their own beyond Skip, Back and the next tab.
