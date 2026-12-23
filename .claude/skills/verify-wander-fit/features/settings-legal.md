# Settings help, legal and account deletion

An athlete finds Send feedback, Training Science, Help & Support, the Privacy Policy, the Terms of Service and the full Health & Fitness Disclaimer in App settings, and can delete their account in two steps. Apple 5.1.1(v) and Google Play require in-app account deletion. The flow walks both delete steps and leaves without deleting; the deletion itself is covered by `convex/__tests__/accountDeletion.test.ts`, `convex/__tests__/clerkWebhook.test.ts` and `app/__tests__/settings.test.tsx`.

## Sub-features

- `settings-send-feedback`: opens the same Send feedback sheet as the flag ([Feedback](./feedback.md)), about App settings.
- `settings-training-science`: opens Training Science (`training-science-title`) with the three phases as words. Understanding your numbers opens in place (`understanding-numbers-title`), not as its own route, and Back returns to Training Science. Back from there returns to App settings, or to Profile when a Profile row opened it.
- `settings-legal-links`: `Help & Support` under Help & feedback, and `Privacy Policy` and `Terms of Service` under Legal, each opening `LEGAL_URLS` (`lib/legal.ts`, from `EXPO_PUBLIC_SITE_URL`) in the browser through `expo-web-browser`. Their accessibility labels end in ", opens in browser".
- `settings-disclaimer`: `Health & Fitness Disclaimer` opens a sheet in the app with the full disclaimer (five numbered sections) and a button to the Terms of Service.
- `settings-email`: the Account group shows the athlete's email. A long one is clipped, in the middle on a phone and at the end on the web; a tap shows it in full.
- `settings-delete-explain`: `Delete account` opens step one: what is lost (program, workout history, 1RM maxes, Intake answers) and that an App Store or Google Play subscription has to be cancelled in device settings. `Keep my account` (`delete-account-cancel`) closes it.
- `settings-delete-confirm`: `Continue` (`delete-account-continue`) opens step two. `Permanently delete my account` (`delete-account-submit`) stays disabled until `DELETE` is typed in `delete-account-confirm-input`. `Back` (`delete-account-back`, labelled `Back to what deleting removes` so it can't be confused with the screen's Back) returns to step one. Both sheets are on the design system: one filled button, the second action as text, no red.
- `settings-delete-run`: confirming calls `api.users.deleteMyAccount` (Clerk user, then every Convex record), clears the First Run draft, signs out and opens the First Run. Unit tests only.

## How to get to it (user POV)

- Sign in, tap the Profile tab, tap App settings, then scroll to Help & feedback, Legal and Account.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all settings-legal`. It exits `0` with `- settings-legal: passed`, and the persona is deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Open App Settings.** It taps `Profile`, then `.maestro/subflows/_open-app-settings.yaml` opens App settings.
- **Training Science.** It opens Training Science (`00b-training-science`), then Understanding your numbers (`00c-understanding-numbers`), and goes Back twice to App settings.
- **Legal and account.** It checks `Help & Support`, swipes up until `id: "Delete account"` is visible, then asserts the two legal links, `id: "Health & Fitness Disclaimer"` and `id: settings-email` (`01-legal-account`). It does not tap the links.
- **Disclaimer.** It taps `id: "Health & Fitness Disclaimer"`, waits for "Not Medical Advice or Physical Therapy" and the notice line (`02-disclaimer`), then taps `health-disclaimer-sheet-close|Close` and waits for that button to go.
- **Delete, step one.** It taps `id: "Delete account"`, waits for `Delete your account?` and asserts the workout history and App Store or Google Play lines (`03-delete-explain`).
- **Delete, step two.** It taps `delete-account-continue|Continue`, waits for `delete-account-confirm-input|Type DELETE to confirm` and asserts `Permanently delete my account` (`04-delete-confirm`).
- **Leave.** It taps `delete-account-back|Back to what deleting removes`, then `delete-account-cancel|Keep my account`, and asserts the `Delete account` row again (`05-account-kept`).
- **Way back.** Back on Profile, the Category row's link opens Training Science, and Back returns to Profile, not App settings (`06-back-on-profile`).
- **Send feedback.** It reopens App settings, opens Send feedback and closes it (`07-send-feedback`).
- **Side effect.** None: the flow never confirms the deletion.
- **Proof.** `e2e-artifacts/settings-legal/web/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `result.json` with `"status": "passed"`.

## Gotchas

- The flow stops before `Permanently delete my account`. The runner deletes the persona after every flow, and the e2e deployment would also need `CLERK_SECRET_KEY` for `deleteMyAccount`. To exercise a real deletion, use a disposable account made for it, never the shared automated-test account.
- The link rows open new tabs on public pages that may not be live yet, so the flow asserts the rows and doesn't follow them.
- App Settings scrolls inside a React Native `ScrollView`, which Maestro web's `scroll` doesn't move. The flow swipes (`.maestro/flow-layout.md`).
- On web, a pressable with an accessibility label is matched by that label (`id: "Delete account"`). The sheets' buttons and the DELETE field are labelled too, so the flow matches `testID|label`.
- On the 625px web viewport the delete sheet's `Keep my account` starts below the fold; the flow swipes the sheet's content up to it. A closed sheet parks just under the viewport, where its title still counts as visible, so the flow waits for `delete-account-cancel` to go instead.
- Both sheets use `FeedbackSheetFrame`, whose close button is labelled `Close`. If a closed sheet ever stays in the tree on web, `id: "Close"` can match the wrong one; close the delete sheet with `delete-account-cancel` instead.
