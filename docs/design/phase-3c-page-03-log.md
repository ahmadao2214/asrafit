# Phase 3C — Page 03 History, Reassessment, Profile & Settings Log

**Date:** 2026-11-28
**Branch:** `t3/page-03-record-storybook` (worktree from `e4e0dd8e`)
**Figma:** `gK252qSTkr3F7wLEyHXFZ6`, page `03 · History, Reassessment, Profile & Settings` (`72:7267`), Chalkboard section `72:7268`. Whiteboard (`72:7269`) is covered by the Storybook scheme toolbar, not a second set of stories.

## What was built

Ten screens in `components/screens/record/`, composed from `components/system` and `components/board/SportBoard`:

| Screen | Component | Class | Figma frame |
|---|---|---|---|
| History empty | `HistoryEmptyScreen` | Board (`boardSurface`), `SportBoard variant="program"` | `46:1686` |
| History | `HistoryScreen` | Instrument | `46:3024` |
| Check-in | `CheckInScreen` | Instrument | `46:3119` |
| Reassessment maxes | `ReassessmentMaxesScreen` | Instrument | `46:3189` |
| Reassessment | `ReassessmentScreen` | Instrument. The finished play stays `variant="program"` until Confirm, then `variant="nextLeg"` on this same screen | `46:3252` |
| Profile | `ProfileScreen` | Instrument | `46:3387` |
| Max sheet | `MaxSheet` (a `SystemSheet` on Profile) | Instrument | `46:3506` / `46:3602` |
| Training Science | `TrainingScienceScreen` | Instrument | `46:3631` |
| Understanding your numbers | `UnderstandingNumbersScreen` (the expanded section as a story, not a route) | Instrument | `46:3686` |
| Settings | `SettingsScreen` | Instrument | `46:3742` |

Shared pieces: `RecordShell.tsx` (ground, safe area, `KeyboardAvoidingView` + `ScrollView keyboardShouldPersistTaps="handled"`, pinned footer, tab bar on History/Profile only), `RecordRow.tsx` (`RecordRow`, `RecordGroup`), `maxes.ts` (sample maxes, `parsePounds`, `formatPounds`), `index.ts` barrel.

Tests: `components/screens/record/__tests__/HistoryReassessment.test.tsx`, `components/screens/record/__tests__/ProfileSettings.test.tsx` (29 tests, both schemes).

## Story ids

`stories/workbench/Page03Record.stories.tsx`, title `Page 03 · Record/History, Reassessment, Profile & Settings`:

- `page-03-·-record-history-reassessment-profile-settings--history-empty`
- `page-03-·-record-history-reassessment-profile-settings--history`
- `page-03-·-record-history-reassessment-profile-settings--check-in`
- `page-03-·-record-history-reassessment-profile-settings--reassessment-maxes`
- `page-03-·-record-history-reassessment-profile-settings--reassessment`
- `page-03-·-record-history-reassessment-profile-settings--profile`
- `page-03-·-record-history-reassessment-profile-settings--max-sheet-open`
- `page-03-·-record-history-reassessment-profile-settings--training-science`
- `page-03-·-record-history-reassessment-profile-settings--understanding-your-numbers`
- `page-03-·-record-history-reassessment-profile-settings--settings`

Every play asserts the visible sample copy, `assertNoForbiddenCopy`, the screen ground, that the filled button is `theme.button` and not `theme.marker` and not `rgb(37, 99, 235)`, and that no more than one control on screen has a filled face.

## Command results

- `bunx tsc --noEmit -p .storybook` — passes.
- `bun run typecheck` — passes.
- `bun run test -- components/screens/record` (Jest, the project runner) — 2 suites, 29 tests pass.
- `bun test components/screens/record` (Bun's built-in runner, as written in the brief) — fails before any test runs: Bun cannot parse `react-native/index.js` (`Unexpected typeof`). The existing `components/screens/onboarding` tests fail the same way under `bun test`. AGENTS.md names Jest as the only runner, so the Jest result above is the real one.
- `bun run proto:check -- --filter page-03` — `20/20 passed` (10 stories × chalkboard + whiteboard, basketball), no console, play or contrast failures.

## Fixed during the check

1. Grouped rows centred their text on web: RNW renders `role="button"` Pressables with the UA's centred text. `RecordRow` labels now set `text="left"`; the Settings play asserts it.
2. Clicked controls kept the browser's blue focus ring in screenshots. Plays that click now blur the active element before the screenshot.

## Figma details not matched

- **Brief over Figma (sample copy):** Back squat is 135 lb (Figma 180 lb). Profile shows Sport, Phase, Week, Training (3 a week), Experience (1–2 years) as fact rows; Figma has one line, "Basketball · Build · Week 4 · 5 days/wk". Reassessment reads "10 of 10" and "You trained every planned session in this phase."; Figma reads "20 of 20 sessions". Settings training days is "3 a week" (Figma "5 / week").
- **History subtitle:** "6 workouts logged" (derived from the list) instead of Figma's "18 workouts · 4 weeks on plan", which does not match the six sessions shown.
- **History empty board:** the brief's `SportBoard variant="program"` (full portrait court, 360 pt tall) instead of Figma's Stage 3 board with day ticks and phase badges.
- **Reassessment board:** `nextLeg` is the system crop from `lib/sportBoards` (370×240). It frames tighter than Figma's `Board/Reassessment Next Leg`; the hoop and the 1/2/3 badges are out of frame. Not changed (lib is out of scope).
- **Back control:** a `TextAction` "Back", as Page 01 does, instead of Figma's 48×48 chevron tile. The system has no icon back button.
- **Titles:** system `Display` 28/34 uppercased, instead of Figma's 30–32 pt.
- **Hairlines and surfaces:** `SurfaceCard` uses the system 0.72 words hairline and the instrument ground; Figma uses a words 5% surface tint and a 9–16% border. Training Science phase cards drop Figma's 2 px left rule.
- **Value field / sheet number:** the maxes field and the sheet value use Barlow Condensed Bold as in Figma; the example prescription on Understanding your numbers is `Title` (Plus Jakarta Sans), since a screen has one Display.
- **Understanding your numbers:** adds a 1RM card with the worked example in words (brief). The example is `4 × 8 @ 100 lb` (75% of the 135 lb max, rounded down to 5 lb) instead of Figma's `@ 135 lb`.
- **Settings:** keeps Figma's "Delete account" text action; no Sign out on this screen (Sign out is on Profile).
- **Check-in energy chips:** the selected chip's label is `marker` (matching `ChoiceRow`); Figma keeps the label in words.

## Seen, not fixed (out of scope)

- Plus Jakarta Sans 500/600/700 render at regular weight on web: `bodyFont` in `tamagui.config.ts` has no `face` map, and `stories/workbench/frame/fonts.ts` registers each weight as its own family at 400. It affects every screen, Page 01 included.
- Keyboard focus on web shows the browser's default blue ring on system controls (no focus style in `components/system`).

## Profile, Training Science, and Settings follow the shipped app

These three stories were redrawn to the arrangement already on `origin/main`, in the system paint. Profile is the athlete’s name, skill and sport, phase and week in words, then the max tiles, Training info, Learn, Feedback & support, App settings, and Sign out. Training Science opens on the three phases with load, reps, and tempo, and the other sections (numbers, intensity, category, profile factors, rest) open in place. App settings is Privacy, Use with Claude, Support & legal, and Delete account. Phase names stay Build, Train, and Sharpen. The stored phase codes stay off the screen.

Rows that open something carry the bare 18pt icon the app already ships (lightbulb, star, bug, sparkles, settings, life buoy, shield, file, heart, trash). Fact rows and Privacy have none. Help, Privacy Policy, and Terms use an external-link mark. Delete stays the words colour. Sign out stays text.

The Training Science play opens Understanding your numbers, checks the prescription, collapses it, then returns the scroll to the top so the shot is the resting page. Rechecked after the redraw: `bunx tsc --noEmit -p .storybook` passes, `bun run test -- components/screens/record` is 2 suites and 29 tests, and `bun run proto:check -- --filter page-03` is 20/20. The phone shots show the top of each screen. Profile’s feedback rows and Sign out, and Settings’ account group, sit below that.

## Astra review, round 1

Review of `b36fb1ac` requested four behavior fixes. Rechecked after the fix: `bunx tsc --noEmit -p .storybook` passes, `bun run test -- components/screens/record` is 2 suites and 30 tests, and `bun run proto:check -- --filter page-03` is 20/20.

1. `parsePounds('82.5')` stays `82.5`. An empty max field stays empty, and Continue stays disabled until every field is a positive number at or under 2000. The story no longer writes `0` for a cleared field.
2. Reassessment opens on the finished program play. Choosing Repeat Build or Move on does not draw or announce. Confirm draws `nextLeg` (Build for a repeat, Train for move on). The story play confirms before the screenshot, so the PNG is the Train leg.
3. Training Science expands "Understanding your numbers" in place. The play opens it, checks the 1RM sentence, then collapses it so the screenshot matches the closed frame. The separate Understanding your numbers story stays.
4. The max sheet will not step to `0` and will not save a non-positive max. Profile's save handler also refuses a value the 1RM rule rejects.
