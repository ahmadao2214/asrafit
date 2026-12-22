# Session replay

Covers #288 (Sentry on iOS and Android) and #289 (PostHog on web, and PostHog on phones).

**Nothing records in any build today.** Turning it on for real people waits for Azhar and for the privacy page (#309).

| | iOS and Android | Web |
|---|---|---|
| Recorder | Sentry, to see what led to an error | PostHog, for usability research |
| Status | Built, off | Not built. The privacy rules are in place. |
| Build switch | `EXPO_PUBLIC_SENTRY_MOBILE_REPLAY=1` | `EXPO_PUBLIC_POSTHOG_WEB_REPLAY=1` |
| Saved consent | `users.sentryReplayOptIn` | `users.sessionReplayOptIn` |

## Who can be recorded, and where

`lib/sessionReplayGate.ts` must say yes to all of these: the build switch is on, the athlete is signed in with intake done, their age group is 18–35 or 36+, they share usage analytics, they turned this provider's switch on in Settings, and the screen allows it.

A 14–17 athlete or an unknown age never passes, and the server refuses to save their consent.

Never recorded: the start screen, sign-in, First Run, the check-in, Profile, Settings, Workout details, a session review, and every sheet. The gate stops recording on those screens. `ReplayExcludedSurface` and the mask in `SystemSheet` also cover them, for the frames around the switch.

On the screens that may be recorded (Today, Program, History, Execute, Training Science), all text, images and vectors are masked. Sentry can't mask a WebGPU or Skia canvas by itself, so `ReplayMask` covers the exercise figure, which shows gender, and the workout seal, which shows the numbers.

## Sentry on phones (#288)

**Why the native side starts late.** Sentry's usual setup (`enableNative: true` with replay rates above 0) starts recording by itself at launch, for everyone, before we know who is signed in. It would also collect touches, breadcrumbs and crashes in native code, where our scrubber can't reach them. So `Sentry.init` is unchanged: JavaScript only, replay rates 0. `lib/sentryReplay.native.ts` starts the native side the first time the gate says yes, with every other collector off. An athlete who never says yes never runs it.

**Rates**

| Environment | Switch off | Switch on |
|---|---|---|
| `replay-test` (internal test, synthetic adults) | 0 / 0 | every session, every error |
| `preview`, `testflight`, `production`, anything else | 0 / 0 | errors only |

No `eas.json` profile uses `replay-test`, and a test keeps it that way. `preview` doesn't count as a test environment: it reaches real Android testers.

"Errors only" keeps about the last minute on the phone and sends it when an error is reported. After that error, Sentry keeps sending until the athlete reaches an excluded screen, leaves the app or turns it off.

**If replay fails,** errors still report. A failed start is tried again next time. A failed stop shuts Sentry's native side down until the app restarts. If the build has no mask view, nothing records.

**What a replay sends beyond the masked frames.** The privacy page (#309) has to cover these. They come from reading the SDK source, not from a captured payload:

- a random ID per install
- phone model, system version, language and app version
- screen class names
- on Android, where the athlete touched the screen

**Known limits**

- iOS leaves masked frames that were never sent in the app's cache after a stop. The SDK clears them the next time its native side starts. If the athlete turned replay off, that may not happen.
- A crash that takes down the whole app sends no replay on iOS, because that needs native crash handling, which is off. Android sends it at the next native start.
- An error that replaces the whole app with the error screen also ends the recording first, so that replay is lost. The error itself is still reported.
- Masking hides content, not layout. Bar lengths and which button is pressed can still show.

## PostHog on web (#289)

**Checked: nothing records.** The client starts with recording disabled, can't load PostHog's recorder script and drops every event it doesn't know, snapshots included.

**Fixed: the excluded screens weren't excluded.** They carry `data-ph-no-capture`, but PostHog only blocks the class `ph-no-capture`, so a recorder would have captured them. `WEB_REPLAY_PRIVACY` (`lib/webReplayPrivacy.ts`) now names the attribute, blocks images, SVG, canvas and video, and masks all text, inputs and attributes. `lib/__tests__/webReplayPrivacy.test.ts` runs the installed PostHog recorder in Chromium. It shows the leak without the rules and none with them.

**Still to build:** the recorder itself. It needs its own upload path, because our transport replaces PostHog's. Masking every attribute also hides CSS class names, so replays would look unstyled. Replace that rule with an allow list (`maskAttributeFn` that keeps `class`), and extend the Chromium test with it.

## PostHog on phones: scope and recommendation

**Recommendation: don't add it now.** Sentry already covers phones, a second recorder would film the same screens, and the earlier decision is one recorder per platform. Look again if usability questions come up on phones that web replays can't answer.

What it would take:

| | |
|---|---|
| Package | `@posthog/react-native-plugin`. Version 2.13.3 fits our `posthog-react-native` 4.87.3, which asks for 2.12.7 or later. Version 3 needs an SDK upgrade first. #289 assumed version 3 was the only option. |
| Build | A new iOS and Android build either way, because it is native code. An over-the-air update can't add it. |
| Consent | Its own field. `sessionReplayOptIn` is the web consent, and a yes there must not carry over. |
| Starting | `enableSessionReplay: false`, then start and stop from `lib/sessionReplay.ts`. Turning analytics back on can restart replay by itself, so stop it before opting out. |
| Masking | `maskAllTextInputs`, `maskAllImages` and `maskAllSandboxedViews` on. There is no option for vectors, so every SVG needs `PostHogMaskView`, as do the figure, the seal, the excluded screens and the sheets. |
| Turn off | `captureTouches`, `captureLog` and `captureNetworkTelemetry`. All three are on by default. |
| Never together | Remove Sentry's replay on phones first. The gate allows one recorder per platform. |

Steps, each with its own yes from Azhar: the privacy page, the package behind an off switch, the next planned build, a payload check with synthetic adults, then a pilot.

## Before anyone real is recorded

1. The privacy page names Sentry replay and the list above (#309).
2. An isolated build with the switch on and `EXPO_PUBLIC_SENTRY_ENVIRONMENT=replay-test`, used with synthetic adults only.
3. On an iPhone and an Android phone, look at the replays and check that:
   - the excluded screens, sheets, figure and seal are covered, including while a screen slides in
   - no text, number or SVG is readable on Today, Program, History and Execute
   - a 14–17 athlete, an opted-out athlete and a signed-out phone send nothing at all
   - turning replay off, signing out and leaving the app each stop it
   - errors still arrive with readable stack traces, with replay on and off
   - Execute stays smooth on an older phone
4. The payload matches the list above.
5. Sentry's replay quota and shortest retention are set, and only Azhar has access.
6. Azhar says yes to the pilot.

**To turn it off:** remove the switch and publish an update. The rates go to 0 and the native side never starts.
