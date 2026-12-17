# Profile

A signed-in athlete opens Profile and sees who they are, their three core-lift maxes, Training Science, App settings, and Feedback options.

## Sub-features

- `profile-redesign-screen`: an `onboarded` persona signs in, taps Profile, and sees the redesign Profile (`components/screens/record/ProfileScreen.tsx`): the name as the title (`profile-title`), the Training info group (its label is uppercase on screen), and the three core lifts by name in one card: Back squat, Bench press, Trap bar deadlift. A lift with no max reads "Not set".
- `profile-max-sheet` opens from any core lift. Manual keeps the ±5 lb steps and Save max. Estimate takes a weight in pounds and 1–10 whole reps, shows the estimated max alongside the saved max, and explains how saving affects working weights. Only Use as my max applies a changed estimate, including a lower one.
- `profile-training-science`: Training Science opens from the Learn group (`training-science-title`) with the three phases as words. Understanding your numbers opens in place (`understanding-numbers-title`), not as its own route, and Back returns to Training Science.
- `profile-settings-and-feedback`: App settings routes to `/(athlete)/settings`, and the Feedback rows open `RatingFeedbackSheet`, `BugReportSheet`, and `FeatureRequestSheet` in place.

## How to get to it (user POV)

Sign in as an onboarded athlete and tap the `Profile` tab in the bottom bar.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and the E2E deployment is current.

- `node scripts/verify/run.mjs all profile` creates an `onboarded` persona, runs `.maestro/web/profile.yaml`, and deletes the persona.
- The web entry launches and runs `.maestro/journeys/profile.yaml`, which signs in through `.maestro/subflows/_sign-in.yaml`.
- On Back squat, the journey records the opening value, enters 100 lb for 5 reps in Estimate and checks for 117 lb. It closes without confirming, then reopens Manual to verify the original value.

## Gotchas

- Profile and Training Science scroll inside a React Native ScrollView. The journey swipes that view to reach rows below the 625px viewport (`.maestro/flow-layout.md`).
- An unset lift opens at 45 lb in Manual and reads "No max saved yet" in Estimate. A single keeps its exact weight. The Epley estimate for more reps rounds to the nearest pound.
- Sign out from Profile stays covered by [Sign in](./sign-in.md), App settings by [App settings](./app-settings.md), and feedback sheets by [Feedback](./feedback.md).
