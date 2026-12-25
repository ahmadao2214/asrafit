# AsraFit

An off-season training app for athletes. An athlete tells it their sport, age group, experience and season dates; it builds a periodized program in three phases (GPP general preparation, SPP specific preparation, SSP sport-specific preparation), schedules the workouts on a calendar, and guides each session set by set.

Everyone who signs up is an athlete. The earlier trainer/client product (trainer dashboards, client invitations, trainer-built workouts) has been removed.

## Stack

| | |
|---|---|
| App | Expo SDK 58, React Native 0.88, React 19.3, Expo Router |
| UI | Tamagui v4 config (shorthand props only), lucide icons, Barlow Condensed for headlines and numbers, Plus Jakarta Sans for text |
| Backend | Convex (queries, mutations, scheduled data) |
| Auth | Clerk (`@clerk/clerk-expo`), token passed to Convex |
| Tests | `bun test` for pure logic and Convex, Jest for components and screens, Maestro YAML flows for journeys |
| Package manager | Bun (`bun.lock`) |

## How a user moves through the app

1. **First Run** (`app/(first-run)`): a new athlete answers a few questions and sees their own program before any account exists ([ADR 0002](docs/adr/0002-account-after-the-program-reveal.md)). Saving the plan creates the account.
2. **Sign in** (`app/(auth)`) for athletes who already have an account.
3. **Athlete tabs** (`app/(athlete)`): Today, Program (week/month calendar with drag-to-reschedule), History, Profile, plus workout detail, execution and Training Science.
4. **Reassessment** (`app/(reassessment)`) at the end of a phase, before the next one unlocks.

Routing between these is decided in `lib/firstRunRoutes.ts` and the guards in `components/AuthGuard.tsx`.

### Age groups

Youth 14–17, Performance 18–35, Vitality 36+ (`"14-17" | "18-35" | "36+"`). Records written before these groups existed may still say `"10-13"` or `"18+"`; `normalizeAgeGroup` in `convex/intensityScaling.ts` maps them on read and `convex/migrations` rewrites them.

### Core lifts

1RM is tracked for Back Squat, Bench Press and Trap Bar Deadlift (`CORE_LIFT_SLUGS` in `convex/userMaxes.ts`).

## Project layout

```
app/            Expo Router screens (route groups above)
components/     screens/ (one folder per area), system/ (shared controls and tokens), exercise-figure/ and more
convex/         Schema, queries, mutations, seed data, migrations
hooks/          The data and state behind each screen
lib/            Pure logic (calendar, scheduling, workout math, the exercise figure), unit tested
.maestro/       Journey flows (web and native)
landing/        The public site, asrafit.app
scripts/        verify/ (E2E runner), sim/ (simulator self-check), release/, Clerk cleanup
docs/           Decisions (adr/), specs in progress and how-to guides
```

## Setup

```bash
bun install
npx convex dev          # first run links a Convex deployment and writes .env.local
bun run start           # Expo dev server
```

`.env.local` needs `EXPO_PUBLIC_CONVEX_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`. Seed reference data (sports, exercises, templates) with the internal functions in `convex/seed.ts` from the Convex dashboard.

## Checks

```bash
bun run test:changed   # the tests your branch can have changed
bun run typecheck      # tsgo --noEmit (typecheck:tsc for tsc fallback)
bun run lint
bun run format:check
```

CI runs every test, and blocks a merge on that, the other three and the web journeys. Testing rules (where tests go, mocks, Maestro journeys, the simulator self-check) are in [AGENTS.md](AGENTS.md).

## Clerk user cleanup

The Clerk Development instance, used for local work and tests, holds 100 users at most. When it's full, clear out test accounts with `scripts/clerk-cleanup.ts`: see [docs/CLERK_USER_CLEANUP.md](docs/CLERK_USER_CLEANUP.md).
