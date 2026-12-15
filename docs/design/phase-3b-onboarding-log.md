# Phase 3B — Page 01 Onboarding & Marketing Audit Log

**Date:** 2026-11-28\
**Branch:** `t3/complete-design-tokens-figma`\
**Base Commit:** `c61c3ee2`\
**Playbook:** `figure-it-out` (Standard rigor) + `/swarm`

---

## 1. Predicate & Scope

> **Done when:** All 10 Page 01 onboarding & marketing screens (`Splash`, `First Run 1/5 Sport`, `2/5 First game`, `3/5 Days`, `4/5 About`, `5/5 Reveal`, `Save plan` sheet, `Sign in`, `Paywall`, and `Landing`) live cleanly under `components/screens/onboarding/` on top of Phase 3A `components/system/` primitives and `<SportBoard>`, obey every rule in `DESIGN.md` and `AGENTS.md` (zero raw hexes, zero `#2563EB`, zero `marker`-filled buttons, zero phase fills, zero red errors, zero forbidden copy `12 weeks` / `13 weeks` / `$35` / `GPP` / `SPP` / `SSP`, zero week-count chips on Step 2, `>= 48pt` CTA, `>= 44pt` touch targets, `KeyboardAvoidingView` on input screens, safe-area insets, tabular numerals, reduced-motion respect, full keyboard accessibility), pass `bun run typecheck`, `bunx tsc --noEmit -p .storybook`, `bun run test:ci`, `bun run proto:check -- --filter page-01`, `@verifier-3b` visual + source sign-off across all 28 Chalkboard & Whiteboard PNGs, and independent GPT-6.2 Astra adversarial review (`PASS`).

---

## 2. Architecture & Built Modules (`components/screens/onboarding/`)

| Module | Screen(s) | Ground / Board Contract (`DESIGN.md`) |
|---|---|---|
| `FirstRunShell.tsx` | Shared Steps 1–4 shell | Board ground (`boardSurface`), live `<SportBoard>` (`maxHeight: 172`), safe area, `KeyboardAvoidingView`, `ScrollView keyboardShouldPersistTaps="handled"`, anchored neutral `ActionButton` |
| `FirstRunSportScreen.tsx` | 1/5 Sport | `stage1` board, search input + all 27 sports (`<SportIcon>` + `ChoiceRow` `marker`-stroke radios) |
| `FirstRunSeasonScreen.tsx` | 2/5 First game | `stage2` board, month/day stepper + `"No set season"` radio; zero week-count chips |
| `FirstRunDaysScreen.tsx` | 3/5 Days | `stage3` board, Mon–Sun `marker`-stroke outline toggles, single-fire Space, disables CTA at 0 days |
| `FirstRunAboutScreen.tsx` | 4/5 About | `stage4` board, `AGE_GROUP_CHOICES` + `YEARS_CHOICES` in separate radiogroups |
| `SplashScreen.tsx` | Splash | Instrument ground (`instrumentBackground`), static WanderFit mark, no play SVG |
| `FirstRunRevealScreen.tsx` | 5/5 Reveal | Board ground (`boardSurface`), full `reveal` `<SportBoard>` + replay control, plain-word `Build / Train / Sharpen`, tabular target date |
| `SavePlanSheet.tsx` | Save plan sheet | `SystemSheet` modal dialog, hairline transparent Google/Apple outline buttons, email input, words-color validation |
| `SignInScreen.tsx` | Sign in | Instrument ground, `KeyboardAvoidingView`, email + 6-digit tabular code steps, words-color validation |
| `PaywallScreen.tsx` | Paywall | Instrument ground (`instrumentBackground`), centered `192×187` `paywallStill` on `boardSurface`, single-line feature rows, zero `$35` / `12 weeks` / `13 weeks` |
| `LandingScreen.tsx` | Landing | Board ground (`boardSurface`), full `reveal` play scene, phone (`402×874`) & fluid layouts, neutral primary CTA |
| `index.ts` | Barrel | Re-exports all Page 01 onboarding & marketing screens and types |

**Storybook Workbench Stories (`stories/workbench/`):**
- `Page01FirstRunIntake.stories.tsx` (`Step1Sport`, `Step1All27Sports`, `Step2FirstGame`, `Step3TrainingDays`, `Step4About`)
- `Page01RevealAndAuth.stories.tsx` (`Splash`, `Step5Reveal`, `SavePlanSheetInteractive`, `SavePlanSheetOpen`, `SignInDefault`, `SignInValidation`)
- `Page01PaywallLanding.stories.tsx` (`Paywall`, `LandingPhone`, `LandingFluid`)

**Unit & Component Tests (`components/screens/onboarding/__tests__/`):**
- `FirstRunIntake.test.tsx`, `RevealAuth.test.tsx`, `PaywallLanding.test.tsx`

---

## 3. Issues Caught & Fixed During Swarm Integration & Verification

1. **Paywall row 3 orphan wrap (`Reassessmen\nt`):** Caught on initial `proto:check` visual audit of `PaywallScreen.tsx` at `402×874`. Tightened row 3 value copy to `"Recalibrates each phase"` so `"Reassessment"` stays cleanly on a single line.
2. **RN Jest vs Web DOM `aria-*` assertions:** RN `<Pressable>` maps `aria-checked`/`aria-disabled`/`aria-selected` onto `accessibilityState` in Jest (and omits `aria-disabled` on web DOM when `false`). Updated `FirstRunIntake.test.tsx` to assert `accessibilityState` and `Step3TrainingDays` `play` to assert `.not.toHaveAttribute('aria-disabled', 'true')`.
3. **Step 2 `Day` stepper clipped behind sticky footer on `402×874`:** Caught by `@verifier-3b` on `step-2-first-game.png`. Reduced `FirstRunShell` `<SportBoard>` `maxHeight` `220` → `172` and tightened stack gaps (`$4` → `$3`, `$3` → `$2.5` in `FirstRunSeasonScreen`) so the full `Target date` card sits cleanly unclipped above the sticky footer.
4. **Step 4 screenshot framing:** `@verifier-3b` noted `Step4About` `play` scrolled the viewport past the top display title before capture. Reset `first-run-scroll` `scrollTop = 0` at the end of `play` so `step-4-about.png` frames `"Tell us about your training"` cleanly.
5. **Open `SavePlanSheet` axe-core + visual coverage:** Both interactive stories closed `SavePlanSheet` via `Escape` before `proto:check` ran its post-`play` axe audit and screenshot. Added `SavePlanSheetOpen` so the open sheet is audited for color contrast and captured in both Chalkboard and Whiteboard (`28/28` stories passing).
6. **Reveal `Target` date tabular alignment & conditional `Back`:** Added `numericValue={Boolean(seasonStart)}` on `FirstRunRevealScreen`'s `Target` `FactRow` for consistent `tabular-nums`, and aligned `FirstRunRevealScreen`'s `Back` `TextAction` to render conditionally only when `onBack` is provided (matching `FirstRunShell`).
