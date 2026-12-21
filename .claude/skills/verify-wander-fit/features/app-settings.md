# App Settings

Profile opens App settings. Training equipment and the exercise figure's skin tone are set here. Assistant access stays hidden by default. After the provider has been verified to refuse minors, eligible adults can allow or withdraw permission here.

## Sub-features

- `app-settings-open`: from Profile, App settings (`profile-app-settings`) opens App settings (`settings-title`).
- `settings-equipment` opens Training equipment. Programs without a saved setup show Gym. Choosing Home reveals optional gear. Save changes sets the default for future workouts. [Workout equipment](./workout-equipment.md) covers changing one session.
- `settings-skin-tone` (#250): under Exercise figure, the `Skin tone` row (`settings-skin-tone`) shows the chosen tone's name as its value (`Skin tone, Medium light` by default). It opens a sheet (`settings-skin-tone-sheet`) with the live figure preview (`settings-skin-tone-preview`, hidden from assistive tech) and five radio swatches, lightest first: Light, Medium light (the default), Medium, Medium dark, Dark (`settings-skin-tone-a` to `-e`, each labelled `<name> skin tone`). A check mark and a ring mark the chosen swatch, and the choice applies at once. `Use default` (`settings-skin-tone-reset`, labelled `Use default skin tone, Medium light`) shows only off the default and restores Medium light. `Done` (`settings-skin-tone-done`) closes the sheet. The tone is kept on this device for this athlete only: never in Convex, never in analytics.
- `app-settings-assistant-row` (#267): the assistant section is one closed row, `Connect your AI assistant` (`settings-assistant-row`), with On or Off as its value while closed (open, the switch says it). It announces whether it is expanded. Tapping it opens the setup in place, and tapping again closes it.
- `app-settings-assistant-access`: inside that row, one switch, `Assistant access` (`settings-assistant-access`), off for every athlete until they allow it. The section is for adults only: it requires a verified authorization provider and appears once the server confirms the athlete's program, intake and last terms answer all say 18 or older, and stays hidden for ages 14–17 and for missing or disagreeing ages (an earlier yes still shows the switch, only to turn it off). While it is off there is no address and no setup steps, and the server refuses every read and write from a signed-in assistant. Turning it on opens a sheet (`assistant-access`) with What it can read, What it can change, Who receives it and How to stop; `Allow access` (`assistant-access-allow`) saves the yes, and `Not now` (`assistant-access-decline`) or dismissing the sheet saves nothing. Turning it off takes one press. Details: `docs/ASSISTANT_DATA_ACCESS.md`.
- `app-settings-connector`: once access is on, the opened row leads with the screen's one copy action (below), then "Or add it yourself" with this build's MCP address (`settings-address`, the deployment's `.convex.site/mcp`, as selectable text with no action of its own, and a hint under it, `settings-address-hint`, saying how to copy it by hand: "Select the address to copy it." on web, "Touch and hold the address to copy it." on native), the screen's one copy action, `Copy setup prompt` with a clipboard icon (`settings-copy-prompt`) that copies a ready-to-paste prompt for the athlete's assistant (the address, how to add it as a remote MCP server or custom connector, and to ask "What’s my workout today?"; never the athlete's name or email; native has no clipboard module, so it opens the share sheet as `Share setup prompt`), and the agent-neutral steps to add a custom connector by hand, ending with a change to a day waiting for the athlete to accept it.
- `app-settings-back`: Back (`Back`) returns to Profile.

## How to get to it (user POV)

- Sign in, tap the Profile tab, then tap App settings near Sign Out. Open Training equipment, choose Home, check Dumbbells and save.
- Under Exercise figure, tap Skin tone, pick Medium dark and tap Done; the row says Medium dark. Open it again, tap Use default and Done; the row says Medium light.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`, whose program and intake are both 18–35. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all app-settings`. It exits `0` with `- app-settings: passed`, and the persona is deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Profile header and maxes.** Check the name and week, open Add your maxes on an empty Profile and verify that Enter and Space reopen it after Close.
- **Open Profile.** It taps `Profile`, then (after the maxes) opens `/profile#sign-out` so the rows near Sign out are in view, and waits for `id: "profile-app-settings|App settings"` (web reports the row by its label) (`01-profile`).
- Open Training equipment (`settings-equipment`) and confirm the old program shows Gym. Tap `settings-equipment-home`, then `settings-equipment-gear-dumbbell` (`01a-equipment`) and `settings-equipment-save`. The row must now say Home (`01b-equipment-saved`). The runner inspects the saved program for Home with just dumbbells.
- **Skin tone (#250).** Swipe if needed to `id: "settings-skin-tone|Skin tone, Medium light"` and tap it. Wait for `id: "settings-skin-tone-d|Medium dark skin tone"` and assert `id: "settings-skin-tone-reset|Use default skin tone, Medium light"` is absent (a new athlete is on the default). Tap the Medium dark swatch, swipe inside the sheet if needed and assert the reset shows (`01c-skin-tone-chosen`). Tap `id: "settings-skin-tone-done|Done"`, wait for the swatch to go and for `id: "settings-skin-tone|Skin tone, Medium dark"` (`01d-skin-tone-saved`). Reopen that row: the reset still shows, so the sheet kept the choice. Tap the reset, wait for it to go, tap Done, and wait for `Skin tone, Medium light` again (`01e-skin-tone-default`).
- Wait for `settings-access-checked` so a pending server response cannot pass as a closed connector. Check the address is absent. On the default deployment the switch is also absent (`02-assistant-unavailable`). The runner expects a closed provider by default. On a verified deployment run `VERIFY_ASSISTANT_ACCESS=enabled node scripts/verify/run.mjs all app-settings` to require the next three steps. A missing section then fails the check.
- **Open the row.** With a verified provider the flow swipes to `id: "settings-assistant-row.*"`, asserts the access switch is not shown yet, taps the row and swipes until `id: "settings-assistant-access|Assistant access"` shows (it can open below the viewport).
- **Off, then Not now.** The flow asserts the "No assistant can read or change your program" line and no `id: settings-address` (`02a-assistant-off`). It taps `id: "settings-assistant-access|Assistant access"`, checks the disclosure (`02b-assistant-disclosure`), taps `id: "assistant-access-decline|Not now"`, and asserts access is still off.
- **Allow access.** It opens the sheet again, swipes to `id: "assistant-access-allow|Allow access"`, taps it and waits for the sheet to close. Then it scrolls down in page order: first to `id: "settings-copy-prompt|Copy setup prompt"`, then to `id: settings-address`. It asserts `Or add it yourself`, `id: settings-address`, `id: settings-address-hint`, and that `id: settings-copy` (the old address-only Copy) is gone, then takes `02-app-settings`. Last, it swipes to assert the custom-connector step and the accept-it step.
- **Turn it off.** It swipes back to the switch, taps it, and asserts the off line and no `id: settings-address` (`02c-assistant-off-again`).
- **Back.** It taps `id: "settings-back|Back"` and waits for `id: "profile-app-settings|App settings"` again (`03-back-to-profile`).
- **Side effect.** Only on the enabled path, the persona's `users.assistantAccess` holds the last answer, turned off. It goes with the persona.
- **Proof.** `e2e-artifacts/app-settings/web/<timestamp>/app-settings/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `e2e-artifacts/app-settings/web/result.json` with `"status": "passed"`.

## Gotchas

- The swatches announce their checked state, but the web runner has no `checked:` selector (it parses it and ignores it), so the flow reads the choice from the reset showing and from the row's value. `components/settings/__tests__/SkinToneSheet.test.tsx` covers the checked state, the check mark and the default.
- The skin-tone preview figure is hidden from assistive tech, and the flow does not assert how it draws. The tone's colors are covered by `lib/__tests__/exerciseFigureSkinTone.test.ts`; a look at the screenshots is the visual check.
- A fresh launch clears local storage, so each run starts on the default tone. The choice is not on the persona and `persona inspect` cannot see it.
- No persona state is 14–17, so the flow cannot verify a youth refusal specifically. `app/__tests__/settings-assistant.test.tsx` covers it, and `convex/__tests__/assistantAccess.test.ts` and `mcp.test.ts` cover the server's refusal.
- Profile scrolls inside a React Native `ScrollView`, which Maestro web's `scroll` doesn't move. The flow opens `/profile#sign-out` instead of scrolling to reach the App settings row (`.maestro/flow-layout.md`).
- The flow proves the switch, not the server's refusal: that needs a signed-in assistant and is covered by `convex/__tests__/mcp.test.ts` (MCP assistant access).
- The steps run past the 625px viewport inside a `ScrollView`, so the flow swipes to reach the last one and swipes back before tapping Back.
- The MCP address differs per deployment (each PR preview has its own), so the flow asserts the element, not the address text.
