# Bug report screenshots and recordings: decision memo (#268)

Status: **approved 2026-12-19, not started** ([answers on #268](https://github.com/ahmadao2214/asrafit/issues/268)). The context half of #268 (screen, control, workout, exercise and set; a screen picker from Profile; a preview of what's sent; the bug icon) is on main.

Attachments need native modules (one paid build), Convex file storage and a schema change (an optional `attachments` field on `bug_reports`). The schema change and the module are approved. The paid build needs its own yes when it's time.

## What reports hold today

- Text the athlete types, a severity, the screen and control the report was opened from, the screen picked from Profile, app version and platform. Signed-in reports can also carry the workout, exercise and set names.
- The sheet says: "Text only. Leave out names, email addresses, sign-in codes and health information."
- Reports live only in Convex `bug_reports`. Feedback alerts by email carry counts only. The `feedback-to-issues` triage never copies athlete text to GitHub.
- Deleting an account deletes its reports (`convex/users.ts`, `ATHLETE_TABLES`). Signed-out reports are deleted 90 days after they're sent.
- Sentry error reports carry no screenshots and no view hierarchy (`lib/sentry.ts`). Sentry session replay (#362) does record the screen, but only for signed-in adults who opt in. The gate is `isAdultAgeGroup` in `lib/sessionReplayGate.ts`, so 14–17 and unknown ages never record. Check the current privacy notice again before adding an attachment option.

## Recommendation

Offer each attachment only with per-report consent. Follow the server rule in `convex/users.ts`. Read the self-reported age group from the athlete’s program, falling back to the latest intake. Allow only 18–35 or 36+. A missing age group or an age of 14–17 keeps reports text-only. This does not verify anyone’s age.

1. **Next build: a screenshot the app takes of its own screen**, only for reports opened from the bug icon on an allowed screen. Reports opened from Profile stay text-only, because the screen behind the sheet is Profile, not the screen the report is about. It captures only AsraFit's view (no status bar, notifications or other apps), at the moment the report opens and before the sheet covers it. The sheet shows a thumbnail with **Attach** off by default. The athlete taps it on, can view it full size, and can remove it. Nothing is attached unless they turn it on.
2. **Later: upload a screen recording the phone made.** A video-only picker, at most 30 seconds and 25 MB, shown before sending. Uploading is far smaller than building our own recorder: in-app recording needs ReplayKit / MediaProjection, an extra system permission prompt on Android, and more native code to maintain.

Hold back for now: the screenshot-taken offer (iOS only tells the app that a screenshot happened, not what's in it, and Android 14+ is similar), and picking images from the camera roll. A gallery upload can contain anything on the phone.

## Rules

| Question | Proposal |
|---|---|
| **Where a screenshot is offered** | An allow list, so a new screen starts out blocked: Today, Program (including week, month and locked week), History, Training science, Understanding your numbers, and the workout screens (details, completed, in progress, session complete, warm-up and its preview, exercise details, exercise list, pause, discard), plus Page not found and Screen error. Everything else in `BUG_SCREENS` is never captured. That covers sign-in and its codes, the First Run (including About you), Save your plan, Profile (name and email), App settings, Delete account, the check-in screens and their notes, maxes and Edit max, Edit set, Rate the app and Request a feature (free text), Health disclaimer, App startup and App error. The list lives in `lib/bugScreens.ts` beside `BUG_SCREENS`, with a test that every key is classified. It should match what session replay masks, so there is one story about what's never captured. |
| **Signed out** | No attachments at all. The signed-out endpoint stays text-only. |
| **Who sees them** | Only the founders with Convex dashboard access. Use a private endpoint that authenticates the founder and checks authorization for this report on every file request. Stream the bytes with private, no-store caching. Never expose a storage URL. They never go to GitHub, PostHog, Sentry or email alerts. Keep report IDs and files private. Exclude safety reports entirely from GitHub, including summaries. |
| **Retention** | Deleted 90 days after upload by a daily cleanup. `bug_reports` has no "closed" timestamp, and `updatedAt` moves with every triage edit, so the attachment records its own `createdAt` with an index. If Azhar wants "90 days after closing" instead, the schema change also needs a `closedAt`. |
| **Account deletion** | Deleting the account deletes the files from Convex storage as well as the rows. It's tested with `convex-test`. |
| **Limits** | Screenshot: JPEG, longest side at most 1280 px, at most 1 MB. Recording: at most 30 s and 25 MB. |
| **Failed upload** | The text is sent first and the file attached afterwards, so a failed upload never loses the report. The sheet says the screenshot didn't attach and offers a retry. |

## Copy that would change

- Sheet subtitle, from "Text only. Leave out names, email addresses, sign-in codes and health information." to something like: "You can attach a screenshot of this screen. Check it first, and leave out names, email addresses, sign-in codes and health information."
- The error screen has its own wording of that line (`components/RootErrorBoundary.tsx`).
- Privacy policy, the Feedback line: add "adults can attach a screenshot or screen recording they choose", who sees it, the 90-day retention and deletion with the account. If the current notice still rules out screen recording, update that language as part of #309. Per the policy's own promise, publish the new version before the build that collects attachments.
- App Store and Play data answers: "Photos or videos" and "Other user content", collected, linked to the account, not used for tracking.

## Decided

1. Screenshots first, recordings by upload later.
2. Adults only, the same rule as session replay.
3. Attachments are deleted 90 days after upload.
4. An optional `attachments` field on `bug_reports`, and a native build that adds `react-native-view-shot` and later `expo-image-picker`.
