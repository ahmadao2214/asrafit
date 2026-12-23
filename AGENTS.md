# AsraFit Development Guidelines

## UI Craft: AI for UI First (Subtract Before Adding)

Every UI build, tweak, or review starts with Emil Kowalski's **"AI for UI"** skills (`emil-unslop-design`, `emil-ui-review`, `emil-design-foundations`, `emil-ui-polish` in `~/.claude/skills/`). Apply them _before_ `impeccable` or any other design skill — including on small iterative fixes, not just new screens.

- **One control per action:** Never place two controls or two visual cues on the same screen or inside the same tappable container that perform the exact same action (e.g., never pair a pencil icon and an inline "+ load" label inside one tappable set row, and never ship two Share buttons for the same payload).
- **One signal per state:** Don't stack redundant words beside an unambiguous glyph (e.g., a checkmark alone means Done visually; keep `"Done"` in `accessibilityLabel` for VoiceOver, and only add a word when the glyph is ambiguous, like `"Skipped"`).
- **Subtract first:** Before adding any icon, caption, badge, divider, or helper line, ask _"what breaks if this is gone?"_ and _"what on this screen already does this job?"_ If nothing breaks or another element already does it, delete it.
- **Inspect real pixels before shipping:** Check the rendered screen (simulator or web export) with a squint test for mismatched baselines, stacked `+` icons, or duplicate cues — passing unit tests alone does not prove visual restraint.

## Keyboard Input Handling

Wrap any screen with input fields in `KeyboardAvoidingView` so the keyboard doesn't hide them:

```tsx
import { KeyboardAvoidingView, Platform } from 'react-native'

;<KeyboardAvoidingView
  behavior={Platform.OS === 'ios' ? 'padding' : undefined}
  style={{ flex: 1 }}
  enabled={Platform.OS === 'ios'}
>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
    {/* Your content with inputs */}
  </ScrollView>
</KeyboardAvoidingView>
```

- `behavior="padding"` on iOS only.
- `keyboardShouldPersistTaps="handled"` on the ScrollView, so a tap outside an input dismisses the keyboard.
- Reference implementation: `/components/screens/onboarding/SignInScreen.tsx` (the route file `/app/(auth)/sign-in.tsx` only renders it)
- Route files in `app/` are thin. The screen component or shell they render owns the keyboard and safe-area handling: `FirstRunShell`, `RecordShell` and `SystemSheet` already do it for the screens built on them.

### Sheet Components with Inputs

For a Tamagui Sheet with input fields, raise the snap point while the keyboard is visible:

```tsx
import { Keyboard, Platform } from 'react-native'

const [isKeyboardVisible, setIsKeyboardVisible] = useState(false)

useEffect(() => {
  if (Platform.OS === 'web') return
  const showSub = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardVisible(true))
  const hideSub = Keyboard.addListener('keyboardDidHide', () => setIsKeyboardVisible(false))
  return () => { showSub.remove(); hideSub.remove() }
}, [])

const snapPoints = isKeyboardVisible ? [85] : [55]

<Sheet snapPoints={snapPoints}>
  <Sheet.Frame>
    <ScrollView keyboardShouldPersistTaps="handled">
      {/* content with inputs */}
    </ScrollView>
  </Sheet.Frame>
</Sheet>
```

Reference implementation: `/components/system/SystemSheet.tsx`

## Safe Area Insets

Every screen accounts for device safe areas (notch, Dynamic Island, home indicator):

```tsx
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// Inside component:
const insets = useSafeAreaInsets()

// Header padding:
pt={insets.top + 16}  // 16px additional padding below safe area

// Footer/bottom padding:
pb={insets.bottom + 16}  // 16px additional padding above home indicator
```

**Reference implementations:**

- Header and footer with safe area: `/components/screens/record/RecordShell.tsx`
- Execution screen: `/components/screens/training/ExecuteQueueScreen.tsx`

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

### Tamagui Stack Components

Use `YStack` for vertical layouts, `XStack` for horizontal:

```tsx
<YStack gap="$4" px="$4">
  <XStack items="center" justify="space-between">
    {/* content */}
  </XStack>
</YStack>
```

The Tamagui v4 config sets `onlyAllowShorthands: true`, so longhand style props that have a shorthand **don't typecheck** (they still work at runtime, which is how they slip in). Use `items`/`justify`/`self`/`content` (align/justify), `bg`, `rounded`, `text` (textAlign), `p*`/`m*`, `t`/`b`/`l`/`r`, `z`, `minW`/`maxW`/`minH`/`maxH`, `grow`/`shrink`. Colors passed through variables or helpers should be typed `ColorTokens` (from `tamagui`), not `string`.

### Loading States

The app has one loading animation, the sport mark that draws once and hops, and no spinners. `scripts/ci/guidance-checks.test.mjs` fails on `Spinner` from Tamagui and on `ActivityIndicator`.

```tsx
import { LoadingScreen } from '../../components/loading'

if (data === undefined) {
  return <LoadingScreen scheme={scheme} message="Loading workout…" />
}
```

- A button that waits: `<ActionButton loading loadingLabel="Saving…" />`.
- Beside a line of words: `InlineLoadingMark` from `components/loading`.

## Convex Patterns

### Queries with auth check

```tsx
const data = useQuery(api.module.queryName, user ? {/* args */} : 'skip')
```

### Mutations with loading state

```tsx
const [isLoading, setIsLoading] = useState(false)
const mutation = useMutation(api.module.mutationName)

const handleAction = async () => {
  setIsLoading(true)
  try {
    await mutation({/* args */})
  } catch (error) {
    console.error('Failed:', error)
  } finally {
    setIsLoading(false)
  }
}
```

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

Pure-Node tests run natively on **`bun test`** (about 5s for ~4,000 tests). Components, screens, the Chromium integration suite and a few Node files that need Jest-only features run on **Jest**, in one run with two projects (`jest.config.js`). `scripts/ci/node-test-split.cjs` owns the split, and `scripts/ci/ci.test.mjs` checks that every Node test file belongs to exactly one runner.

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

- **Components**: `components/<area>/__tests__/<ComponentName>.test.tsx` (e.g. `components/workout/__tests__/`), or `components/__tests__/` for top-level components
- **Screens**: `app/__tests__/<screen-name>.test.tsx`
- **Lib/Utils**: `lib/__tests__/<module-name>.test.ts`
- **Hook logic**: `hooks/__tests__/<hook-name>.test.ts`
- **Convex functions**: `convex/__tests__/<module-name>.test.ts`

### Test Setup Pattern (Jest component/screen test)

```tsx
import React from 'react'
import { render, fireEvent } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  return <TamaguiProvider config={config}>{children}</TamaguiProvider>
}

describe('ComponentName', () => {
  it('renders correctly', () => {
    const { getByText } = render(<ComponentName />, { wrapper: AllTheProviders })
    expect(getByText('Expected text')).toBeTruthy()
  })
})
```

### Mocking Common Dependencies

```tsx
// Mock Convex
jest.mock('convex/react', () => ({
  useQuery: jest.fn(),
  useMutation: jest.fn(),
}))

// Mock Expo Router
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}))

// Mock Safe Area
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

// Mock Auth
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'test-user', name: 'Test User' },
    isLoading: false,
  }),
}))
```

### What to Test

- Component renders without crashing
- User interactions (press, input changes)
- Conditional rendering based on props/state
- Loading and error states
- Data transformations and business logic

### Logic Test Pattern (lib / hooks / convex)

```ts
import { calculateSomething } from '../calculations'

describe('calculateSomething', () => {
  it('returns the expected value', () => {
    expect(calculateSomething(2)).toBe(4)
  })
})
```

### Running Tests

```bash
bun run test                     # every test once: bun test, then Jest
bun run test -- <pattern>        # routes matching file(s) to bun test and/or Jest automatically
bun run test:unit                # bun test only (pure-Node tests)
bun run test:unit -- <pattern>   # bun test, files whose path contains <pattern>
bun run test:jest -- <pattern>   # Jest only, specific files
bun run test:watch               # Jest watch mode
bun run test:ci                  # CI mode: bun test --randomize, then jest --ci --randomize
bun run typecheck                # tsgo --noEmit over the whole project, tests included (typecheck:tsc for tsc fallback)
```

Before opening a PR, `bun run test:ci` and `bun run typecheck` should both pass; CI blocks on both. In CI (`.github/workflows/checks.yml`) the unit tests run as `Unit tests (Bun)` plus four parallel `Unit tests (Jest RN n/4)` shards, and typecheck, lint and format run together in `Typecheck, lint & format`. Bun is the only package manager (`bun install`; the lockfile is `bun.lock`).

**Reference implementations:**

- Component tests: `components/system/__tests__/TypographyButton.test.tsx`
- Screen tests: `app/__tests__/training-science.test.tsx`
- Lib tests: `lib/__tests__/calculations.test.ts`
- Convex tests: `convex/__tests__/userMaxes.test.ts`, and with `convex-test`: `convex/__tests__/authGuards.test.ts`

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
