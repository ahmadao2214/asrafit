# Android Back

Regression for #446: on Android, the Back button or gesture closed the app from Workout details, with or without a sheet open. Settings and Training Science did the same.

## Sub-features

- `android-back-closes-sheet`: with a sheet open, Back closes the sheet and stays on the screen. Every `SystemSheet` does this.
- `android-back-workout-detail`: with no sheet open, Back on Workout details goes to the tab the workout was opened from, Today or Program, like the Back at the top left.
- `android-back-profile-screens`: Back on App settings goes to Profile. Back on Training Science goes to the screen that opened it, App settings or Profile. In Understanding your numbers it goes to Training Science first.

## How to get to it (user POV)

On an Android phone, open a workout from Today, tap Warm-up, and press Back twice. Open one from Program and press Back. Then open App settings from Profile, Training Science from there, and press Back twice.

## Driving it with Maestro

Preconditions: an Android emulator or phone with a build targeting the E2E backend, and an onboarded E2E persona. iOS has no Back button.

- `node scripts/verify/android.mjs run android-back` runs `.maestro/native/android-back.yaml` on the E2E release APK with an onboarded persona. It is also in the nightly `ANDROID_FLOWS`. Evidence goes to `e2e-artifacts/android/android-back/`.
- On a build that is already signed in, start on Today and run `.maestro/native/subflows/_back-from-screens.yaml`.
- `app/__tests__/workout-detail-start.test.tsx`, `settings.test.tsx`, `training-science.test.tsx` and `components/system/__tests__/SystemSheetAndroidBack.test.tsx` cover a sheet closing before its screen, whichever listened first, a workout opened from Program, and a screen that arrives with a sheet already open. `workout-finish.test.tsx` and `workout-execute-report.test.tsx` cover Back in Execute, where it opens Pause.

## Gotchas

- Back on Today, Program, History and Profile still closes the app: the tabs keep no history on purpose (`app/(athlete)/_layout.tsx`).
- With the keyboard up, the first Back only hides the keyboard. Android does that before the app hears about it.
- A new screen opened from a tab needs `useAndroidBack` (`hooks/useAndroidBack.ts`), or Back closes the app from it.
