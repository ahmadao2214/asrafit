# App Settings

An athlete opens App Settings from Profile and finds how to connect any MCP-capable AI assistant (Claude, ChatGPT, Cursor and others) to their program. New journey in PR #128 (the Wander Fit chat connector). The connector itself is covered by Convex tests and live checks; this flow covers the in-app place that tells the athlete how to add it.

## Sub-features

- `app-settings-open`: from Profile, App settings (`profile-app-settings`) opens App settings (`settings-title`).
- `app-settings-connector`: the "Connect your AI assistant" section shows "Connector address" with this build's MCP address (`settings-address`, the deployment's `.convex.site/mcp`, as selectable text with no action of its own, and a hint under it, `settings-address-hint`, saying how to copy it by hand: "Select the address to copy it." on web, "Touch and hold the address to copy it." on native), the screen's one copy action, `Copy setup prompt` with a clipboard icon (`settings-copy-prompt`) that copies a ready-to-paste prompt for the athlete's assistant (the address, how to add it as a remote MCP server or custom connector, and to ask "What’s my workout today?"; never the athlete's name or email; native has no clipboard module, so it opens the share sheet as `Share setup prompt`), and the agent-neutral steps to add a custom connector by hand, ending with a change to a day waiting for the athlete to accept it.
- `app-settings-back`: Back (`Back`) returns to Profile.

## How to get to it (user POV)

- Sign in, tap the Profile tab, then tap App settings near Sign Out.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all app-settings`. It exits `0` with `- app-settings: passed`, and the persona is deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Profile header and maxes.** It waits for `id: profile-title` (the name), asserts `id: profile-week`, then the three max buttons (`id: "profile-max-<slug>|(Add|Edit) <Lift> max.*"` for back squat, bench press and trap bar deadlift), taps Back squat, waits for `Back squat 1RM`, asserts `id: "max-sheet-value-box|Back squat one-rep max, .* pounds"` and `Save max` (`00-max-sheet`), then closes the sheet with `id: "max-sheet-close|Close"` without saving. Closing returns focus to the tile, so `pressKey: Enter` and then Space (`inputText: " "`) each reopen the sheet (`00b-max-sheet-from-keyboard`), and it closes it after each (keyboard, #181).
- **Open Profile.** It taps `Profile`, then (after the maxes) opens `/profile#sign-out` so the rows near Sign out are in view, and waits for `id: "profile-app-settings|App settings"` (web reports the row by its label) (`01-profile`).
- **App Settings.** It taps `id: "profile-app-settings|App settings"` and asserts `id: settings-title`, `Connector address`, `id: settings-address`, `id: settings-address-hint`, that `id: settings-copy` (the old address-only Copy) is gone, `Connect your AI assistant`, `id: "settings-copy-prompt|Copy setup prompt"` and the custom-connector step (`02-app-settings`), then swipes up to assert the accept-it step and swipes back down to Back.
- **Back.** It taps `id: "settings-back|Back"` and waits for `id: "profile-app-settings|App settings"` again (`03-back-to-profile`).
- **Side effect.** None: the screen only reads the build's Convex URL.
- **Proof.** `e2e-artifacts/app-settings/web/<timestamp>/app-settings/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `e2e-artifacts/app-settings/web/result.json` with `"status": "passed"`.

## Gotchas

- Profile scrolls inside a React Native `ScrollView`, which Maestro web's `scroll` doesn't move. The flow opens `/profile#sign-out` instead of scrolling to reach the App settings row (`.maestro/flow-layout.md`).
- The steps run past the 625px viewport inside a `ScrollView`, so the flow swipes to reach the last one and swipes back before tapping Back.
- The MCP address differs per deployment (each PR preview has its own), so the flow asserts the element, not the address text.
