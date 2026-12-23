# Guidance checks

The checks for issue #280 cover five rules in `AGENTS.md` and verify the file paths it cites. `scripts/ci/guidance-checks.mjs` defines the checks, and `scripts/ci/guidance-checks.test.mjs` runs them on fixtures and on the repo.

The tests run in the existing `Unit tests (Bun)` job, because `scripts/ci/run-bun-tests.mjs` collects every `scripts/**/*.test.mjs`. They add about one second. No workflow, `package.json` script, branch protection rule or build setting changed.

```bash
bun run test:unit -- scripts/ci/guidance-checks
```

## What catches each regression

| Rule | Regression | Caught by | Still needs a person |
|------|------------|-----------|----------------------|
| Keyboard avoidance | A file renders `<TextInput>` without a `KeyboardAvoidingView` or `Keyboard.addListener` in the file or a component it renders | `findKeyboardGaps` | Whether the input is inside the wrapper, `behavior="padding"` on iOS only, `keyboardShouldPersistTaps`, and how it looks with the keyboard up. Check in the simulator. |
| Safe areas | A route screen in `app/` has no `useSafeAreaInsets()`, `useWindowInsets()` or `<SafeAreaView>` in its file or the files of components it renders, not counting its `LoadingScreen` | `findSafeAreaGaps` | Whether the insets are applied to the right header and footer. Check in the simulator. |
| Test locations | A tracked `*.test.*` file that neither `bun test` nor Jest picks up, so it never runs | `findOrphanTests` | Whether a feature has tests at all, and whether they test the right thing. |
| New journeys | A native Maestro flow that no feature-map file covers | `findUnmappedFlows` | Whether a change is a new journey and needs a flow. Nothing detects a journey with no flow. |
| No spinners | A file in `app/`, `components/` or `hooks/` uses `Spinner` or `ActivityIndicator` instead of the loading mark in `components/loading` (#238) | `findSpinners` | Whether a wait shows anything at all, and a spinner drawn by hand or by another library. Test files are not checked. |
| Paths in `AGENTS.md` | A named file that no longer exists | `findMissingDocPaths` | Whether the file is still the right example. |

Already enforced elsewhere, so not repeated here:

- Each Node test file has exactly one runner, and the lists match what Jest reports: `scripts/ci/ci.test.mjs`.
- Each web flow has a feature file in the four-section format: `scripts/verify/feature-map.test.mjs`.
- Tamagui shorthands, `ColorTokens` and one-argument `expect`: `bun run typecheck`.

## Fixtures

The keyboard fixtures replace only the wrapper in `SignInScreen.tsx` and expect exactly one gap. `MaxSheet.tsx` still gets its keyboard handling from `SystemSheet`. A second fixture removes handling only from `SystemSheet` and expects a gap for `MaxSheet.tsx`. One safe-area fixture removes insets from `SignInScreen.tsx` alone and expects only the sign-in route to fail. The unused `TabBar` export in `components/system/index.ts` still has its own insets. A second fixture strips insets from `components/` and expects both the sign-in and workout execution routes to fail. Orphan tests and unmapped flows use made-up paths.

## What the checks found on main (bd15837d)

- **Stale references, fixed here.** `AGENTS.md` named `/app/(auth)/sign-in.tsx` as the keyboard example and two `app/(athlete)/workout/` routes as the safe-area examples. Those route files only render a screen component now. None of the 22 route screens renders a text input, and one calls `useSafeAreaInsets` itself. The references now point at the components that do the work.
- **Two route files need no insets.** `app/index.tsx` renders a redirect or the full-bleed loader. `app/(auth)/google-save-callback.tsx` only redirects.
- **Two native flows have no feature-map entry:** `training-science-navigation.yaml` and `workout-navigation.yaml`. They are recorded in `KNOWN_UNMAPPED_NATIVE_FLOWS` as a baseline. Whether each gets a feature file is the owner's call. A new unmapped native flow fails the test.
- **No orphan tests** among 304 tracked test files. The keyboard check passes with one exemption for `FeedbackField`, a shared field that gets its handling from `FeedbackSheetFrame` in the sheets that render it.

## Limits

- Both layout checks scan source files and follow relative imports for JSX tag identifiers, resolving explicit named re-exports. They inspect the selected top-level component and local components it renders. Nested functions and conditional branches inside one component are treated as a single body. The keyboard check recognizes literal `<TextInput>` tags. Review the rendered hierarchy to confirm that the wrapper surrounds each input and that the layout applies the insets in the right places.
- Playwright web journeys, Maestro flows and the simulator were not run for this change. It reads files only.
- `AGENTS.md` still describes "a Tamagui Sheet" in the sheet section, and `components/system/SystemSheet.tsx` renders that `<Sheet>` directly.

## Related pull requests

- **#168** is retired. It proposed adding `TEAM.md`.
- **#242** is being superseded. The checks here cover its orphan-test and documentation-path checks and exercise the keyboard and safe-area rules against the current screen components.

## Rollback

Revert the commit, or delete `scripts/ci/guidance-checks.mjs` and `scripts/ci/guidance-checks.test.mjs`. Nothing else imports them. The `AGENTS.md` reference fixes are correct without the checks and can stay.
