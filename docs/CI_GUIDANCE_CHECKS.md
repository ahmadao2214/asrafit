# Guidance checks

Four rules in `AGENTS.md` were prose only. `scripts/ci/guidance-checks.mjs` now checks them, and `scripts/ci/guidance-checks.test.mjs` runs the checks on fixtures and on the repo. This is the first step of issue #280. It replaces no guidance: every rule stays in `AGENTS.md`.

The tests run in the existing `Unit tests (Bun)` job, because `scripts/ci/run-bun-tests.mjs` collects every `scripts/**/*.test.mjs`. They add about one second. No workflow, `package.json` script, branch protection rule or build setting changed.

```bash
bun run test:unit -- scripts/ci/guidance-checks
```

## What catches each regression

| Rule | Regression | Caught by | Still needs a person |
|------|------------|-----------|----------------------|
| Keyboard avoidance | A file renders `<TextInput>` and nothing it imports has a `KeyboardAvoidingView` or a `Keyboard.addListener` | `findKeyboardGaps` | Whether the input is inside the wrapper, `behavior="padding"` on iOS only, `keyboardShouldPersistTaps`, and how it looks with the keyboard up. Check in the simulator. |
| Safe areas | A route screen in `app/` reaches no `useSafeAreaInsets()` or `<SafeAreaView>` | `findSafeAreaGaps` | Whether the insets are applied to the right header and footer. Check in the simulator. |
| Test locations | A tracked `*.test.*` file that neither `bun test` nor Jest picks up, so it never runs | `findOrphanTests` | Whether a feature has tests at all, and whether they test the right thing. |
| New journeys | A native Maestro flow that no feature-map file covers | `findUnmappedFlows` | Whether a change is a new journey and needs a flow. Nothing detects a journey with no flow. |
| Paths in `AGENTS.md` | A named file that no longer exists | `findMissingDocPaths` | Whether the file is still the right example. |

Already enforced elsewhere, so not repeated here:

- Each Node test file has exactly one runner, and the lists match what Jest reports: `scripts/ci/ci.test.mjs`.
- Each web flow has a feature file in the four-section format: `scripts/verify/feature-map.test.mjs`.
- Tamagui shorthands, `ColorTokens` and one-argument `expect`: `bun run typecheck`.

## Fixtures

Each rule has a passing and a failing fixture. The passing ones are real files (`SignInScreen.tsx`, `MaxSheet.tsx`, `app/(auth)/sign-in.tsx`, `app/(athlete)/workout/execute/[id].tsx`). The failing ones are those same files read with the safeguard removed, so a check that stops seeing the real code fails its own test. Orphan tests and unmapped flows use made-up paths added to the real file list.

## What the checks found on main (bd15837d)

- **Stale references, fixed here.** `AGENTS.md` named `/app/(auth)/sign-in.tsx` as the keyboard example and two `app/(athlete)/workout/` routes as the safe-area examples. Those route files only render a screen component now. None of the 22 route screens renders a text input, and one calls `useSafeAreaInsets` itself. The references now point at the components that do the work.
- **Two route files need no insets** and are exempt with the reason in `SAFE_AREA_EXEMPT`: `app/index.tsx` and `app/(auth)/google-save-callback.tsx` render only a redirect or the full-bleed loader.
- **Two native flows have no feature-map entry:** `training-science-navigation.yaml` and `workout-navigation.yaml`. They are recorded in `KNOWN_UNMAPPED_NATIVE_FLOWS` as a baseline. Whether each gets a feature file is the owner's call. A new unmapped native flow fails the test.
- **No orphan tests** among 304 tracked test files, and no input without keyboard handling in reach.

## Limits

- "In reach" means somewhere in the file's relative imports. A screen that imports a shell but renders its input outside it passes. The check follows relative imports only, and it knows `<TextInput>` only: an input from a new library is not seen.
- The keyboard check found no gaps on main, so its only failing evidence is the fixtures.
- Playwright web journeys, Maestro flows and the simulator were not run for this change. It reads files only.
- `AGENTS.md` still describes "a Tamagui Sheet" in the sheet section, while no file in `app/` or `components/` renders `<Sheet>`. `SystemSheet` is the implementation. That wording is left for a docs pass.

## PR #168 and PR #242

Read from their descriptions on 2026-12-20. Neither diff was applied or changed.

- **#168** adds `TEAM.md`. It is 381 commits behind main, and `TEAM.md` is not on main. Its description gives the build limit as 15 iOS builds a month, where `AGENTS.md` now gives the cost per build on the Starter plan. Reconcile that before it merges. The machine-wide charter loads from the user's own config in every checkout. Repo rules load from `AGENTS.md` at the worktree's commit, so a worktree made from a stale local `main` gets old rules: the worktree for this change started at #124 and described a single Jest runner.
- **#242** is a draft, 329 commits behind, and conflicts with main. Its keyboard, safe-area and sheet checks were written against screens that have since moved into `components/screens/`, so they need re-evaluating on current code before any guidance is removed. Its ablation eval was not rerun here: it costs money and needs the owner's approval. Its `orphanTests` and `checkDocPaths` ideas are covered by the checks above.

## Rollback

Revert the commit, or delete `scripts/ci/guidance-checks.mjs` and `scripts/ci/guidance-checks.test.mjs`. Nothing else imports them. The `AGENTS.md` reference fixes are correct without the checks and can stay.
