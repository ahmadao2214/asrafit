# Save your plan on iPad

## Sub-features

- `save-plan-keyboard` keeps the email field and cursor visible as the keyboard opens. The athlete can scroll to Send code and read a validation error with the keyboard still open.
- `save-plan-code` shows six boxes for one accessible verification field. A complete code submits once. Removing a digit, pasting a code with a space, retrying after rejection and requesting a new code should all work.

## Driving it with Maestro

Follow [First Run](./first-run.md) on a signed-out test build through Save my plan. Start with a newly opened sheet, blank email and the on-screen keyboard enabled. Run `.maestro/native/save-plan-keyboard.yaml`. The invalid address stays on the device.

Inspect the two screenshots for the focused field and the validation message. Repeat in a narrow iPad window and with a floating keyboard. On the test account journey, also check the name and code fields, iOS AutoFill and VoiceOver. Never put a real email or verification code in recordings.
