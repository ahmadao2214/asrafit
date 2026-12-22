# Settings telemetry

An athlete turns usage analytics off or back on from App Settings, and the choice is saved on their account. Session replay is off in every build that ships today: its switch appears only in a build that sets a replay switch (see `replay-opt-in`).

## Sub-features

- `settings-opens-from-profile`: from Profile, App settings (`profile-app-settings`) opens App settings (`settings-title`) with a `Privacy` section and, for an eligible adult with a verified provider, a `Connect your AI assistant` section.
- `analytics-opt-out-persists`: turning off `Share usage analytics` saves `analyticsOptOut` on `users` through `api.users.updateTelemetryPreferences` and opts the PostHog client out at once. The row is a switch (`settings-analytics`, `role="switch"`, named by its label, drawn as a `SwitchMark` (`settings-analytics-switch`) stroked in the marker when on and the muted words when off; tapping anywhere on the row flips it; no On/Off text). Its description (`settings-analytics-supporting`) is one fixed line, "App activity and workout stats.", in both states, so the row keeps its height when it flips (a state-specific line reflowed it on Android). The row's content carries the state as an id, `settings-analytics-on` or `settings-analytics-off`; off stays off after leaving and reopening the screen.
- `replay-opt-in` (#288, #289): each platform has one recorder, Sentry on iOS and Android and PostHog on web, and its own saved consent (`users.sentryReplayOptIn`, `users.sessionReplayOptIn`). A yes to one never turns on the other. The switch (`settings-replay`) sits under `Share usage analytics`, names its provider, and appears only in a build with `EXPO_PUBLIC_SENTRY_MOBILE_REPLAY=1` (iPhones only; Android is blocked) or `EXPO_PUBLIC_POSTHOG_WEB_REPLAY=1` (web), to a signed-in adult with intake done, while analytics is on. Turning it off, or turning analytics off, stops recording at once. No build ships either switch until the privacy policy names replay (#309), and the TestFlight and production profiles must never set them (`lib/__tests__/sessionReplayGate.test.ts`). Sentry's iOS recorder exists and is off, Android is blocked until a new native build, and PostHog's web recorder isn't built. Unit tests only: a check with real recordings needs the isolated build in `docs/SESSION_REPLAY.md`.
- `youth-replay-guard`: the replay switch is never offered to 14–17 or unknown ages, and the server refuses either consent for them. Unit tests only.

## How to get to it (user POV)

- Sign in, tap the Profile tab, then tap App settings near Sign Out.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The backend has this branch's Convex functions (`users:updateTelemetryPreferences`). CI's PR preview does; the shared dev deployment may not.
- The persona is `--state onboarded`. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all settings-telemetry`. It exits `0` with `- settings-telemetry: passed`, and the persona is deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Open App Settings.** It taps `Profile`, opens `/profile#sign-out`, taps `profile-app-settings`, and asserts `id: settings-title`, `Privacy`, the "App activity and workout stats." description and `id: settings-analytics-on` (`01-settings-telemetry`).
- **Turn analytics off.** It taps `id: "Share usage analytics"` waits for `id: settings-analytics-off` and checks `settings-analytics-on` is gone (`02-settings-opted-out`).
- **Persistence.** It taps `id: "Back"`, waits for `profile-app-settings`, reopens App Settings, waits for `id: settings-analytics-off` again and checks the description is unchanged (`03-settings-persisted-off`).
- **Restore.** It taps the switch again and waits for `id: settings-analytics-on`.
- **Keyboard (#181).** The tap leaves focus on the switch. Space (`inputText: " "`) turns analytics off (`settings-analytics-off`), and `pressKey: Enter` turns it back on (`settings-analytics-on`).
- **Side effect.** `analyticsOptOut` on the persona's `users` row, read back through the reopened screen.
- **Proof.** `e2e-artifacts/settings-telemetry/web/<timestamp>/settings-telemetry/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `result.json` with `"status": "passed"`.

## Gotchas

- On web the switch row's id is its accessibility label, so the flow taps it as `id: "Share usage analytics"`.
- Maestro web reports no checked state for a switch, so the flow asserts the state id on the row's content (`settings-analytics-on` / `-off`, set in `RecordRow`). The description no longer changes with the state.
- Back lands on Profile at its earlier scroll position, near Sign Out, so the flow waits for `profile-app-settings`, not `Training info`.
