# Android large text

Regression for #458: with Android's text size at 1.5x, the tails of "y" and "g" were cut off in section titles.

## Sub-features

- `android-large-text-tails`: the shared text styles (`components/system/Typography.tsx`) show whole letters at 1x, 1.5x and the largest text size.
- `android-large-text-normal`: at 1x they look the same as before the fix.

## How to get to it (user POV)

On an Android 14 or later phone, raise the font size in the phone's display settings. Open AsraFit signed out and answer the intake up to "Tell us about your training". Look at "Years of strength training" and "Birth month and year".

## Driving it with Maestro

Preconditions: an Android 14 or later emulator or phone, with a build targeting the E2E backend. No account is needed.

- Read the current text size first: `adb shell settings get system font_scale`.
- For each of `1.0`, `1.5` and `2.0`, run `adb shell settings put system font_scale <size>`, then `.maestro/native/android-large-text.yaml` with `-e VERIFY_URL=native -e TEXT_SIZE=<size>`.
- Put the first value back when done. If it was `null`, run `adb shell settings delete system font_scale`.
- Look at `android-large-text-<size>-about` and the other screenshots. The flow proves the screens open; only a person or an agent looking at the pixels can tell whether a tail is cut.
- `components/system/__tests__/TextScale.test.tsx` checks the line height of every text style against Android's curve.

## Gotchas

- iOS and Android 13 and earlier scale every size alike, so they can't catch this bug.
- The flow isn't in `ANDROID_FLOWS` (`scripts/verify/android.mjs`): that runner doesn't set the text size.
- Buttons, tab labels, sheet titles, cards and the scorebug set their own line heights, so this fix doesn't change them.
