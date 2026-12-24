# What's new

An athlete opens What's new from App settings and reads the recent changes, newest first (#265).

## Sub-features

- `whats-new-list`: `settings-whats-new`, under Help & feedback between Send feedback and Training Science, opens `/whats-new` (`whats-new-title`). Changes are grouped by day, each with a title and one line, from `WHATS_NEW` in `lib/whatsNew.ts`. The list is in the app, so it needs no connection.
- `whats-new-dot`: a dot (`settings-whats-new-dot`) after the row's label while the newest entry is one this device hasn't opened. The row then reads "What's new, new changes". Opening the list clears it. A device with nothing stored starts with no dot and remembers the newest entry. Unit tests only (`lib/__tests__/whatsNew.test.ts`, `app/__tests__/whats-new.test.tsx`): the journey's browser starts empty, so it checks that there is no dot.
- `whats-new-back`: Back, and Android's Back button, return to App settings.

## How to get to it (user POV)

- Sign in, tap Profile, tap App settings, then What's new under Help & feedback.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all whats-new`. It exits `0` with `- whats-new: passed`, and the persona is deleted.
- **The row.** It opens App settings, swipes to `id: "settings-whats-new|What’s new"` and checks there is no `settings-whats-new-dot` (`01-whats-new-row`).
- **The list.** It taps the row, waits for `whats-new-title`, scrolls to one older entry, checks its title and line (`02-whats-new`), and scrolls back up.
- **Back.** It taps `id: "whats-new-back|Back"`, then Training Science, which can only be tapped with App settings on top (`03-back-in-settings`). On the web a covered screen still counts as visible, so waiting for `settings-title` would prove nothing.
- **Proof.** `e2e-artifacts/whats-new/web/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `result.json` with `"status": "passed"`.

## Gotchas

- The label has a typographic apostrophe (’). A straight one doesn't match.
- To see the dot in a browser, set `whats-new` in local storage to the id of an older entry, such as `equipment-choice`, and reload. An id that isn't in the list shows no dot.
