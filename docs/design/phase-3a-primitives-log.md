# Phase 3A — Shared Redesign Primitives Audit Log

**Date:** 2026-11-28\
**Branch:** `t3/complete-design-tokens-figma`\
**Base Commit:** `b42b15e0`\
**Playbook:** `figure-it-out` (Standard rigor) + `/swarm`

---

## 1. Predicate & Scope

> **Done when:** All 6 core Phase 3A redesign primitives (`tokens`, `Typography`, `Button`, `Scorebug`, `TabBar`, `Card`/`ChoiceRow`/`FactRow`/`Divider`, and `SystemSheet`) live cleanly under `components/system/` with zero regressions to legacy `app/` screens or tests, obey every rule in `DESIGN.md` and `AGENTS.md` (zero raw hex literals, Barlow Condensed `$display`, `tabular-nums`, neutral 48pt button never painted with `marker`, `0.72` muted/divider/scrim, `0.4` grab pill, transparent ground-flush 4-tab bar, keyboard-aware native sheet, `>= 44pt` touch targets), pass `bun run typecheck`, `bunx tsc --noEmit -p .storybook`, `bun run test:ci`, `bun run proto:check -- --filter primitives`, `@verifier-3a` visual + source audit, and independent cross-provider adversarial review.

---

## 2. Architecture Decision: Clean `components/system/` Layer

Per [implementation_plan.md](file:///Users/azharahmad/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/821374f3-796a-4c5e-b867-449b8e7740e0/implementation_plan.md) ("rebuild from approved Figma frames — do not reskin legacy screens"), all new primitives live in `components/system/` rather than mutating legacy `components/Typography.tsx` (still referenced by live `app/` screens until Phase 4 cutover).

| Module | Exports | Design Contract (`DESIGN.md` / `AGENTS.md`) |
|---|---|---|
| `components/system/tokens.ts` | `systemRoles`, `useSystemRoles`, `SystemThemeProvider`, `hexWithAlpha`, opacity constants | 6 OKLCH roles only from `sportTheme(sport, scheme)`; `0.72` muted/divider/scrim, `0.4` grab |
| `components/system/Typography.tsx` | `Display`, `Title`, `SectionTitle`, `Body`, `Supporting`, `Caption`, `Overline`/`LabelCaption`, `numeric` | Barlow Condensed (`$display`) on `Display`; Plus Jakarta Sans on all others; `tabular-nums` helper; `>= 12pt` |
| `components/system/Button.tsx` | `ActionButton`, `TextAction` | Neutral 48pt filled face (`theme.button`), opposite neutral label (`ink`/`chalk`), `rounded={14}`, reduced-motion-safe press (`scale(0.97)` → `1`); flush-left `TextAction` `>= 44pt` |
| `components/system/Scorebug.tsx` | `Scorebug` | 3 cells only (`Week` in `marker` Barlow Condensed tabular; `Phase` plain words, no pill fill; `thirdCell(season)` from `lib/todayScorebug.ts`); wraps cleanly; optional `onPress` |
| `components/system/TabBar.tsx` | `TabBar`, `SYSTEM_TABS` | 4 tabs (`Today`, `Program`, `History`, `Profile`), transparent ground-flush, `0.72` top hairline, `marker` active, `0.72` inactive, `useSafeAreaInsets().bottom`, `>= 44pt` |
| `components/system/Card.tsx` | `SurfaceCard`, `Divider`, `FactRow`, `ChoiceRow` | Concentric `12pt` radius, `1px` `0.72` hairlines (never gray), `ChoiceRow` uses `marker` stroke/dot/label with transparent bg |
| `components/system/SystemSheet.tsx` | `SystemSheet` | `instrumentBackground` ground, `16pt` top radius, `0.72` scrim, `0.4` grab pill, native `Keyboard` snap elevation (`[55]` → `[85]`), `ScrollView keyboardShouldPersistTaps="handled"`, `insets.bottom + 16` |
| `components/system/index.ts` | Barrel | Re-exports all Phase 3A primitives cleanly for Phases 3B–3D |

---

## 3. Issues Caught & Fixed During Integration Loops

1. **Tamagui v4 `onlyAllowShorthands: true` (`w` / `h`):** `@tamagui/config/v4` does not define `w`/`h` shorthands (only `minW`/`maxW`/`minH`/`maxH`, with `width`/`height` full names). Fixed across all 7 files.
2. **RNTL `disabled` press bubbling on `ChoiceRow`:** `XStack` with `onPress={undefined}` allowed RNTL `fireEvent.press` to bubble to `<ChoiceRow props.onPress>`. Fixed by wrapping `ChoiceRow` in `<Pressable disabled={disabled} onPress={() => { if (!disabled) onPress() }}>` with inner `<XStack pointerEvents="none">`.
3. **Interactive `Scorebug` cell centering on web:** `<Pressable>` rendered a `<button>` defaulting to `text-align: center`. Caught in live `proto:check` PNG inspection and fixed with `items="flex-start"` + `text="left"` so interactive and static scorebugs align identically.
4. **Repository typography guard (`lib/__tests__/typography.test.ts`):** Pre-redesign F08 test banned all uppercase across `components/`. Added a narrow carve-out strictly for `components/system/Scorebug.tsx` and `components/system/Typography.tsx` (honoring `DESIGN.md` §The scorebug: uppercase Caption labels with `0.08em` tracking) while keeping the `12pt` floor and sentence-case check enforced everywhere else.
5. **Verifier nits addressed before commit:** Aligned `ActionButton` reduced-motion guard to `reducedMotion !== false` (suppressing press scale during native's initial `null` tick), and replaced literal forbidden-string array in `PrimitivesScorebugTabBar.stories.tsx` with regexes.
