# AsraFit Development Guidelines

## UI Craft: AI for UI First (Subtract Before Adding)

Every UI build, tweak, or review starts with Emil Kowalski's **"AI for UI"** skills (`emil-unslop-design`, `emil-ui-review`, `emil-design-foundations`, `emil-ui-polish` in `~/.claude/skills/`). Apply them _before_ `impeccable` or any other design skill — including on small iterative fixes, not just new screens.

- **One control per action:** Never place two controls or two visual cues on the same screen or inside the same tappable container that perform the exact same action (e.g., never pair a pencil icon and an inline "+ load" label inside one tappable set row, and never ship two Share buttons for the same payload).
- **One signal per state:** Don't stack redundant words beside an unambiguous glyph (e.g., a checkmark alone means Done visually; keep `"Done"` in `accessibilityLabel` for VoiceOver, and only add a word when the glyph is ambiguous, like `"Skipped"`).
- **Subtract first:** Before adding any icon, caption, badge, divider, or helper line, ask _"what breaks if this is gone?"_ and _"what on this screen already does this job?"_ If nothing breaks or another element already does it, delete it.
- **Inspect real pixels before shipping:** Check the rendered screen (simulator or web export) with a squint test for mismatched baselines, stacked `+` icons, or duplicate cues — passing unit tests alone does not prove visual restraint.

## Keyboard and safe areas

- Wrap any screen with input fields in `KeyboardAvoidingView` (`behavior="padding"` and `enabled` on iOS only), around a `ScrollView` with `keyboardShouldPersistTaps="handled"`. Example: `/components/screens/onboarding/SignInScreen.tsx`.
- Build sheets on `/components/system/SystemSheet.tsx`. It already handles the keyboard, the safe area and Android Back. Don't build another raw Tamagui `Sheet`.
- Add `useSafeAreaInsets()` to the padding at the top of a header and the bottom of a footer. Examples: `/components/screens/record/RecordShell.tsx`, `/components/screens/training/ExecuteQueueScreen.tsx`. Something that covers the whole window (a modal or a sheet) uses `useWindowInsets()` instead, so it also clears the status bar while the offline line is showing.
- Route files in `app/` are thin. The screen component or shell they render owns the keyboard and safe-area handling: `FirstRunShell`, `RecordShell` and `SystemSheet` already do it for the screens built on them.

## 1RM Core Lifts

The app tracks 1RM (One Rep Max) for these core compound lifts, defined in `/convex/userMaxes.ts` (`CORE_LIFT_SLUGS`):

| Slug                | Name              | Notes                                                         |
| ------------------- | ----------------- | ------------------------------------------------------------- |
| `back_squat`        | Back Squat        | Lower body primary                                            |
| `bench_press`       | Bench Press       | Upper body push. "Chest press" means Bench Press in this app. |
| `trap_bar_deadlift` | Trap Bar Deadlift | Posterior chain primary                                       |

## Workout Template Naming

Workouts can be reordered, so template names are descriptive and carry no day numbers:

**Good:**

- "Lower Body Foundation"
- "Upper Push/Pull"
- "Power & Conditioning"

**Avoid:**

- "Lower Body Foundation - Day 1"
- "Day 2: Upper Body"

## Component Patterns

### Tamagui

Use `YStack` for vertical layouts and `XStack` for horizontal.

The Tamagui v4 config sets `onlyAllowShorthands: true`, so longhand style props that have a shorthand **don't typecheck** (they still work at runtime, which is how they slip in). Use `items`/`justify`/`self`/`content` (align/justify), `bg`, `rounded`, `text` (textAlign), `p*`/`m*`, `t`/`b`/`l`/`r`, `z`, `minW`/`maxW`/`minH`/`maxH`, `grow`/`shrink`. Colors passed through variables or helpers should be typed `ColorTokens` (from `tamagui`), not `string`.

### Loading States

The app has one loading animation, a pen that draws the athlete's sport mark over and over (`lib/loadingLanes.ts`), and no spinners. `scripts/ci/guidance-checks.test.mjs` fails on `Spinner` from Tamagui and on `ActivityIndicator`.

```tsx
import { LoadingScreen } from '../../components/loading'

if (data === undefined) {
  return <LoadingScreen scheme={scheme} message="Loading workout…" />
}
```

- A button that waits: `<ActionButton loading loadingLabel="Saving…" />`. A line runs along its foot.
- Part of a screen, such as a sheet that is saving: `SmallLoadingMark` from `components/loading`, over one line of words.

## State That Moves in Steps

- When a screen or a flow is in one of several steps (closed, asking, saving, failed), keep one value that names the step and one function that says which step follows. Don't spread it over several booleans: two of them can be true at once, and that is where taps and slow answers lose data. Example: `lib/executeStage.ts`.
- Put the id of the thing in the state when the screen outlives it (`confirmingDiscard` in `hooks/useTodayScreen.ts` holds the session's id).
- "Not known yet" and "no" are different steps. Don't store both as `null`.
- Test the unhappy steps: a second tap, an answer that comes late or never, leaving while it saves.

## Convex Patterns

- A query that needs a signed-in user passes `"skip"` until the user is loaded: `useQuery(api.module.queryName, user ? { /* args */ } : "skip")`.
- A button that calls a mutation shows that it is working and clears that state in `finally`, so a failed save never leaves it stuck.
- Never push a branch's functions to the shared `wander-fit-e2e` dev deployment. It breaks CI runs that are using it. A pull request that changes the backend gets its own preview deployment.

## Testing Requirements

**All new features must include unit tests.** This is a mandatory requirement for any PR.

### Journeys

- A new journey ships with a new Maestro flow and a feature-map entry in `.claude/skills/verify-wander-fit/features/`.
- A changed journey updates its flow in the same PR.
- Pure logic needs unit tests only.
- An escaped bug gets a regression flow.
- If the per-PR web suite goes over 10 minutes, the slowest flows move to nightly.

The flow layout and the Maestro findings for this suite are in `.maestro/flow-layout.md`.

`scripts/ci/guidance-checks.test.mjs` checks the keyboard, safe-area, test-location and feature-map rules on every run of `bun run test:unit`. It can't tell whether a screen looks right or whether a change is a new journey, so those stay with you and the reviewer. What it covers and misses: `docs/CI_GUIDANCE_CHECKS.md`.

### Verifying UI changes

- To verify a UI change in the app, use the `verify-wander-fit` skill (`.claude/skills/verify-wander-fit/SKILL.md`; Cursor and Codex reach the same files through `.cursor/skills/` and `.agents/skills/`). It launches the web export against the E2E backend, runs doctor, drives the Maestro journeys with fresh personas, keeps the evidence and cleans up.
- `/create-verification-skill` and `/maintain-verification-skill` are pstack's skills, vendored in `.claude/skills/`. A Codex agent that can't run a slash command reads the `SKILL.md` and follows it. Provenance, license and the nightly maintenance run: `.claude/docs/pstack/README.md`.

### Two Test Runners: `bun test` and Jest

Pure-Node tests run natively on **`bun test`** (most files take a fraction of a second; `SLOW_BUN_FILES` in `scripts/ci/node-test-split.cjs` lists the slow ones). Components, screens, the Chromium integration suite and a few Node files that need Jest-only features run on **Jest**, in one run with two projects (`jest.config.js`). `scripts/ci/node-test-split.cjs` owns the split, and `scripts/ci/ci.test.mjs` checks that every Node test file belongs to exactly one runner.

| Runner                                      | Directories                                                                                                                            | File type                               | Environment                                                                                                                                                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun test` (`scripts/ci/run-bun-tests.mjs`) | `convex/__tests__/`, `lib/__tests__/`, `hooks/__tests__/` (`*.test.ts`); `scripts/**`, `landing/**`, `babel/__tests__/` (`*.test.mjs`) | `*.test.ts`, `*.test.mjs`               | Bun, no React Native runtime. One process for all files locally, four in CI, so module state and globals are shared between files.                                                                                         |
| Jest `node` project                         | Only the files in `JEST_NODE_FILES` (`scripts/ci/node-test-split.cjs`)                                                                 | `*.test.ts`, `*.test.mjs`               | Node via a plain Babel setup (not `babel.config.js`). For the Playwright runner tests, `@jest-environment jsdom`, `jest.mock('react-native' \| 'expo-*')` that Bun 1.3.5 can't hoist, and `jest.advanceTimersByTimeAsync`. |
| Jest `react-native` project                 | `app/**/__tests__/`, `components/**/__tests__/`                                                                                        | `*.test.tsx` (`*.test.ts` also matches) | `jest-expo` preset: RN renderer, native module mocks, `babel-preset-expo`.                                                                                                                                                 |

- A new Node test goes to `bun test` by default. Use `JEST_NODE_FILES` for tests that require Jest or launch Chromium. Document the reason beside the entry.
- Under `bun test` files share a process (one locally, four in CI). Restore what you change in `afterEach` (`jest.useRealTimers()`, `globalThis` properties, spies), and don't rely on two `Date.now()` calls differing: fast runs land in the same millisecond, so step the clock with fake timers.
- Use the Jest globals (`describe`, `it`, `expect`, `jest.fn()`, `jest.mock()`) with no import. Their types come from `@types/jest` via `"types"` in `tsconfig.json`.
- `expect` takes one argument. To say which case failed inside a loop, put the case in the value, e.g. `expect(missing).toEqual([])`.
- Convex tests that use `convex-test` load the functions with `convexModules()` from `jest/convexModules.ts`, not Vite's `import.meta.glob`.
- A hook test that needs React Native rendering (e.g. `renderHook`) goes next to a component or screen, not in `hooks/__tests__/`.
- Agent worktrees under `.claude/worktrees/` are excluded from Jest and `tsc`.
- A Vitest test from an older branch converts with `node scripts/codemods/vitest-to-jest.mjs <file>`. It is safe to run again, and `--check` lists files that still need it.

### Test File Locations

- **Components**: `components/<area>/__tests__/<ComponentName>.test.tsx` (e.g. `components/screens/training/__tests__/`), or `components/__tests__/` for top-level components
- **Screens**: `app/__tests__/<screen-name>.test.tsx`
- **Lib/Utils**: `lib/__tests__/<module-name>.test.ts`
- **Hook logic**: `hooks/__tests__/<hook-name>.test.ts`
- **Convex functions**: `convex/__tests__/<module-name>.test.ts`

### Writing a test

Copy the setup from the nearest example rather than starting from scratch. A component or screen test renders inside `TamaguiProvider` and mocks `convex/react`, `expo-router`, `react-native-safe-area-context` and `useAuth` as needed. Cover interactions, conditional rendering, and the loading and error states. Keep one test for each distinct failure, and prefer a real screen or Convex operation over a test that copies its logic.

- Component: `components/system/__tests__/TypographyButton.test.tsx`
- Screen: `app/__tests__/training-science.test.tsx`
- Lib: `lib/__tests__/weeksOnPlan.test.ts`
- Convex: `convex/__tests__/userMaxes.test.ts`, and with `convex-test`: `convex/__tests__/authGuards.test.ts`

### Running Tests

```bash
bun run test:changed             # only the tests your branch can have changed, on both runners (--list shows them)
bun run test                     # every test once: bun test, then Jest
bun run test -- <pattern>        # routes matching file(s) to bun test and/or Jest automatically
bun run test:unit                # bun test only (pure-Node tests)
bun run test:unit -- <pattern>   # bun test, files whose path contains <pattern>
bun run test:jest -- <pattern>   # Jest only, specific files
bun run test:watch               # Jest watch mode
bun run test:ci                  # CI mode: bun test --randomize, then jest --ci --randomize
bun run typecheck                # tsgo --noEmit over the whole project, tests included (typecheck:tsc for tsc fallback)
```

Before opening a PR, `bun run test:changed`, `bun run typecheck`, `bun run lint` and `bun run format:check` should pass. Leave the full suite to CI: it finishes in about 90 seconds there, and here it takes the machine from every other agent. Run it locally only to chase a failure that needs it. A change to a file every test goes through, such as `package.json` or a patch, prints a warning: only CI covers those. CI blocks a merge on the full suite, types, lint and format, and on the web flows (`Web E2E (advisory)`, required despite its name). In CI (`.github/workflows/checks.yml`) the unit tests run as three `Unit tests (Bun n/3)` shards, which the required `Unit tests (Bun)` check waits for, plus four parallel `Unit tests (Jest RN n/4)` shards, and typecheck, lint and format run together in `Typecheck, lint & format`. Bun is the only package manager (`bun install`). Never delete or regenerate `bun.lock`: that moves every dependency at once. Patch the entries you need and pin new ones.

### What's new

A pull request that changes something an athlete would notice adds one entry at the top of `WHATS_NEW` in `lib/whatsNew.ts`: the day it ships (check it again when you merge), a short title, and one line in words an athlete would use. No version numbers. Never remove an entry or change its `id`: devices remember the newest one they opened. Leave out fixes nobody would notice. The entry is part of the app, so it never names something that version doesn't have.

### EAS builds

- Builds cost money (Starter plan: $2 iOS, $1 Android, $45 credit a cycle that resets on the 13th). The rules are in `docs/BUILDS.md`.
- Every merge to main ships itself (`.github/workflows/release-on-main.yml`): JavaScript changes go out as an over-the-air update to `testflight` and `preview` plus a web deploy; a native change asks Azhar to approve a build. So merging reaches testers' phones within minutes.
- Never start a build yourself (`eas build`, `eas workflow:run`, a `testflight-*` or `android-preview-*` tag, or approving a `native-build` run) unless the user asks for that build in the same message. A build starts one way: its tag.
- Publish by hand only with `bun run ota:publish`, never plain `eas update`. Publish to production only when the user asks for it in the same message.
- If only the TestFlight upload failed, resubmit the existing build with `eas submit --id`. Don't rebuild.

### Simulator self-check

- Before you ask for review, show the changed journey working in a simulator.
- Iterate on the local simulator.
- Do at most one EAS cloud simulator run per pull request, for the recording. Cap it with `--max-duration-minutes 5` or less, and link the recording in the pull request description. Cloud minutes are scarce: the plan includes 60 a month for everything.
- Never leave a cloud session running. Run `eas simulator:stop` when you finish, even after a failure.
- The simulator check adds to the journey tests under Journeys above; it doesn't replace them. A new journey still ships with a Maestro flow and a feature-map entry, and a changed journey updates its flow.
- How to run both loops: `scripts/sim/README.md`. The cloud run is `bun run sim:cloud-check`.
