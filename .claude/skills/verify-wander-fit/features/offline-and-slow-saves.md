# Offline, slow saves and failed saves

What the athlete reads when the connection or a save goes wrong (#348). The copy is in `lib/saveMessages.ts`.

A Convex mutation waits in memory while the app is offline and is sent on reconnect. So a slow save is never sent a second time, no message claims it didn't save, and closing the app is what loses it. Logged sets are the exception (`kept-sets`).

## Sub-features

- `offline-line`: one line above every screen (`offline-line`), after the connection has been gone 4 seconds with the app in front, or 8 seconds on a launch that never connected. Gone on reconnect. It pushes the screen down instead of covering it. Not shown for a short drop, a normal cold start, or time spent in the background.
- `start-slow`: a start still going after 5 seconds says so by the button (`today-start-slow`; on the workout screen, the line above the clock, `workout-note`), unless the offline line is showing. The workout opens when the start lands if the athlete is on that screen then, also after leaving it and coming back. Otherwise it is paused.
- `sets-not-saved`: a failed set save is sent again by itself, with a growing wait. From the second failure in a row Execute says the sets are on this device (`execute-not-saved`); it clears when one saves, and hides while the offline line shows. Next never waits for a save.
- `discard`: a failed discard says so in the dialog (`today-paused-discard-failed`). A slow one closes the dialog, says it is still going (`today-paused-note`) and holds Resume and Discard, because sets logged after a Resume would be refused once the discard lands. The workout screen holds Resume too, for a discard or a finish (the same line).
- `finish`: a slow finish lets Done leave for Today while the same save carries on (`finish-note`, then `today-paused-note`). A failed one offers Try again and Finish later (`finish-later`), which pauses the workout. If the finish fails after the athlete left, its sets are saved as plain progress before Resume comes back, and an alert says whether they were.
- `ended-elsewhere`: a workout finished on another device still takes the sets logged here where they are empty there, also from a late Finish or Exit, and Execute goes to Today. It finishes once. A set that can't be kept (logged on the other device, or its exercise was taken out) is named in one alert (`A set wasn’t saved`). A discarded one takes no more saves, says so and goes to Today (`execute-discarded`). The app reads this from the session's status, because production hides why the server refused a save.
- `kept-sets`: the sets the server may not have are kept on the phone from the tap on. After the app was closed, the workout opens with them, or the tabs send them (`hooks/useSendKeptSets.ts`), also into a workout finished elsewhere since. Rules: `lib/lateSets.ts`.
- `profile-sheets`: a slow save says the sheet can be closed. If it fails after that, an alert says what didn't save.
- `check-in`: slow maxes let Continue go on, and their fields stay as sent until that save settles. Back leaves that save too. A slow check-in offers Go to Today, which says it is still saving (`today-check-in-saving`) in place of the check-in card.
- `one-signal`: while the offline line shows, the slow notes leave "keep the app open" to it.

## How to get to it (user POV)

Turn on airplane mode with the app open and wait. Then start, discard or finish a workout, or save something in Profile.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and an onboarded persona is signed in on Today.

No flow can drop the connection: Maestro's airplane mode is Android only, and the web runner has no step for it. `.maestro/journeys/today-program.yaml` checks that the line stays away on a normal launch.

By hand on the web export: `node scripts/verify/run.mjs launch`, sign in with a persona, then set the browser's network to Offline (DevTools, or Playwright's `context.setOffline(true)`). To see a refused save, answer the `Mutation` message on the Convex WebSocket with a failed `MutationResponse` (Playwright's `routeWebSocket`).

## Gotchas

- On the web the browser reports a lost network at once. On a phone Convex can take up to a minute to notice a connection that dropped silently, so the line can come late.
- A sheet on a phone covers the line, so the sheets carry their own note.
- Unit coverage: `components/__tests__/OfflineFrame.test.tsx`, and the slow and failed cases in `app/__tests__/today-card.test.tsx`, `workout-finish.test.tsx`, `workout-execution-hooks.test.tsx`, `profile-progress.test.tsx` and `reassessment-screens.test.tsx`.
