# Profile

A signed-in athlete opens Profile and sees who they are, their three core-lift maxes, Training Science, App settings, and Feedback options.

## Sub-features

- `profile-redesign-screen`: an `onboarded` persona signs in, taps Profile, and sees the redesign Profile (`components/screens/record/ProfileScreen.tsx`): the name as the title (`profile-title`), the Training info group (its label is uppercase on screen), and the three core lifts by name in one card: Back squat, Bench press, Trap bar deadlift. A lift with no max reads "Not set".
- `profile-max-sheet`: tapping Back squat opens the Max sheet, titled "Back squat 1RM", with the ±5 lb steps and one filled button, Save max. Close dismisses it.
- `profile-training-science`: Training Science opens from the Learn group (`training-science-title`) with the three phases as words. Understanding your numbers opens in place (`understanding-numbers-title`), not as its own route, and Back returns to Training Science.
- `profile-settings-and-feedback`: App settings routes to `/(athlete)/settings`, and the Feedback rows open `RatingFeedbackSheet`, `BugReportSheet`, and `FeatureRequestSheet` in place.

## How to get to it (user POV)

Sign in as an onboarded athlete and tap the `Profile` tab in the bottom bar.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and the E2E deployment is current.

- `node scripts/verify/run.mjs all profile` creates an `onboarded` persona, runs `.maestro/web/profile.yaml`, and deletes the persona.
- The web entry launches and runs `.maestro/journeys/profile.yaml`, which signs in through `.maestro/subflows/_sign-in.yaml`.

## Gotchas

- Profile and Training Science scroll inside a React Native ScrollView. The journey swipes that view to reach rows below the 625px viewport (`.maestro/flow-layout.md`).
- Sign out from Profile stays covered by [Sign in](./sign-in.md), App settings by [App settings](./app-settings.md), and feedback sheets by [Feedback](./feedback.md).
