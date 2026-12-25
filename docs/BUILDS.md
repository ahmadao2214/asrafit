# Builds and the EAS budget

iOS builds are the scarcest thing in this project. The Expo account is on the
**Starter plan** ($19 a month), which includes **$45 of build credit** per
cycle. Each iOS build costs **$2** and each Android build **$1**; past the
credit, Expo bills the overage (24 iOS builds in the November cycle cost $6
over). Expo does not stop builds at any number, so the budget below is ours:
**stay inside the $45 credit**, which is 15 iOS plus 15 Android builds a cycle. The cycle resets on the **13th**. Cloud
simulator time is a separate budget (60 minutes a month, see
`scripts/sim/README.md`).

**What is charged.** A build cancelled before a worker picks it up is free. A
build that errors, or is cancelled after it started, can be charged like a
finished one: on 2026-12-18 the errored build 80 and build 82, cancelled six
minutes in, were both counted. Treat every started build as spent.

## What a merge ships

Every merge to main runs `.github/workflows/release-on-main.yml`. Merging is
Azhar's yes for the update and the web deploy (2026-12-18). Builds cost money,
so each one waits for his tap.

| Main has, compared with what is live | What ships |
|---|---|
| New JavaScript, styles or images | An update to iOS `testflight` and Android `preview`, and a web deploy to app.asrafit.app |
| New native code (the fingerprint moved) | The web deploy, and one build per platform after Azhar approves it. The phone update waits for the build. |
| Only docs, tests, CI, Maestro flows or `landing/` changes | Nothing |

- **Compared with what is live, not with the last commit.** For each channel the
  plan finds the commit behind its newest update (or, with none, its newest
  finished build); for the web, the commit recorded on the live deployment. It
  ships what changed since then. So a docs-only merge right after an app change,
  or a push of several commits, still ships the app change.
- **Native or not** is decided per platform: native-changed means no finished
  build on its channel has main's fingerprint. While a build of that fingerprint
  is queued or running, nothing more is asked for.
- **Hourly catch-up.** A scheduled run every hour ships anything that's behind:
  JavaScript merged while a build was running, once the build is done, or what
  was held for a Convex deploy. It never asks for a build; a merge does, and so
  does **Run workflow** on the workflow's GitHub page (the way to ask again).
  A commit that is already live is never published or deployed twice.
- **Only the pipeline deploys the web app.** The Vercel project's Git link is
  disconnected on purpose. Don't reconnect it.
- **Backend first.** The plan reads production Convex's function list. If the
  app calls something production doesn't have, nothing ships and the run says
  what's missing. Deploy Convex (Azhar's yes each time); the next run ships it,
  or re-run the workflow from its page on GitHub. The check compares function
  names only, never arguments: an app that sends a new argument to a function
  production already has is not held (`scripts/release/backend-check.mjs`).
- **Approving a build.** GitHub shows "Review deployments" on the run's
  `Approve build` job, and on the GitHub app. Approving it lets `Start builds`
  push the tags (`testflight-…` and/or `android-preview-…`); the Expo GitHub app
  builds from them. That job refuses if a build of the same native code is
  already starting, running or finished, so two approvals can't build twice.
  If another run of the same EAS workflow is still going, the job fails red
  instead: re-run it once that run ends.
  The run's summary shows the plan and what the cycle has spent. If several
  merges queue up, only the newest approval waits; older ones are cancelled.
- **Superseded runs.** If main moves on while a run is going, its update and web
  steps skip; the newer run compares with what is live and ships everything.
- **Keys.** `EXPO_TOKEN`, `VERCEL_TOKEN`, `CONVEX_DEPLOY_KEY_PROD` and
  `SENTRY_AUTH_TOKEN` (web source maps; the deploy still runs without it) live in the
  `release` environment; `native-build` has Azhar as the required reviewer.
  Both only accept main.
- **Dry run.** `node scripts/release/plan.mjs --base <sha> --fingerprints base --dry-run`
  plans a commit against any earlier one with no keys; `node scripts/release/deploy-web.mjs --dry-run`
  builds the web app, checks the backend in the bundle and opens it in Chromium,
  then stops. A pull request that changes the pipeline runs the plan dry.

**Rolling back.** Pause first, or the hourly run ships main again within the
hour: set the repository variable `RELEASE_PAUSED` to `true`
(`gh variable set RELEASE_PAUSED --body true`). While it's set, every run plans
nothing, and a job already queued checks it again before it ships. A job that is
already shipping finishes, so also cancel any run still going
(`gh run list --workflow release-on-main.yml --status in_progress`, then
`gh run cancel <id>`). Fix main, then delete it (`gh variable delete RELEASE_PAUSED`).

- Update: `npx eas-cli update:rollback`
- Web: the run's summary prints `npx vercel@latest promote <previous deployment> --yes`
- Build: TestFlight keeps earlier builds; expire the bad one in App Store Connect

## The rules

1. **Use an update when you can.** The pipeline does this on every merge that
   only changes JavaScript, styles or images.
2. **A merge never builds by itself.** A native change asks, and Azhar taps.
   GitHub Actions checks (Jest, typecheck, web E2E) are free and run on every push.
3. **Verify before you merge.** Changes are proven on the local iPhone
   simulator, the web E2E suite, and unit tests. Merging now reaches testers'
   phones within minutes.
4. **Never rebuild to fix an upload.** When the build succeeds and only the
   TestFlight upload fails (Apple agreements, certificates, App Store Connect
   outages), resubmit the same build:
   `npx eas-cli submit -p ios --id <build id> --profile testflight`.
5. **A PR build is the exception.** Build a PR branch only when the co-founder
   has to hold it on a phone before merge, and say so in the PR. It counts
   against the same budget.
6. **Agents never start a build.** No `eas build`, `eas workflow:run`, release
   tag, or approval of a `native-build` run unless the user asks for that build
   in that message.
7. **Start a build one way: push a tag.** Never also run the workflow by hand.
   A tag push and a manual run are two separate builds (see below).

## Budget per cycle (13th to 12th)

Stay inside the $45 credit: 15 iOS builds ($30) and 15 Android builds ($15).
Builds now happen only when native code changes, so most cycles use a handful.
Past the credit each iOS build costs $2; when the cycle gets close, batch native
changes into one merge.

## How to release

A release starts **one way only: push a `testflight-*` tag** for the exact
commit, from a fresh fetch:

```sh
git fetch origin main
git tag testflight-2026-11-20 origin/main
git push origin testflight-2026-11-20
```

The Expo GitHub app sees the tag and runs `.eas/workflows/release-testflight.yml`:
an iOS build with the `testflight` profile, then a TestFlight upload. Testers in
"Offseason Asrafit Testers" get it automatically.

**Then wait.** The run takes about a minute to show up in
`npx eas-cli workflow:runs` and on expo.dev. Don't push a second tag and don't
start `eas workflow:run` in that minute: each one is another build. On
2026-12-18 a tag push plus a manual run built every attempt twice (builds 79
and 80, then 81 and 82). The release workflow waits five minutes for the run
after it pushes a tag. If none appears, the job fails and prints what to check
and the command to run.

**Don't use `eas workflow:run` for releases.** It works on any workflow file
whatever its `on:` says, so nothing in the file stops it; the rule is this
page. It also resolves a branch name such as `--ref main` against your *local*
branch, which on 2026-12-18 was a month stale and nearly built a November app.
If you ever must run it by hand (the GitHub app is down), pass a full commit
SHA, check the "Using workflow file … at <sha>" line, and push no tag.

**Android** builds the same way from an `android-preview-*` tag
(`.eas/workflows/release-android-preview.yml`): the `preview` profile, an APK for
internal testers.

**A PR branch** builds the same way: push the branch, then tag its head commit,
e.g. `testflight-pr-358-9764a4e`. Say in the PR why it needed a build.

Check what's been used this cycle:

```sh
npx eas-cli build:list --platform ios --limit 30
```

or the usage page at https://expo.dev/accounts/amazinaz/settings/usage.

### The `testflight` profile

TestFlight builds use the `testflight` profile, not `production`. Both have
the same backend, the production sign-in and Sign in with Apple. `testflight`
reads its stored variables from the `production` EAS environment and listens
on its own update channel:

```sh
bun run ota:publish -- --channel testflight --message "..."
```

An update to `testflight` needs a clean, current main, like production. The
App Store release goes back to the `production` profile.

## Before a release

- **Credentials.** The iOS distribution certificate and provisioning profile
  expire once a year, and a build with expired ones fails. Check the dates, and
  renew them, with `npx eas-cli credentials -p ios` (needs the Apple login).
- **Store privacy answers.** Before the next App Store or Play release, check
  that both list gender: linked to the athlete, used for app functionality, not
  for tracking (App Store privacy answers and Play's data safety form, #306).
- **Apple agreements.** If an upload fails with "Unable to find Apple ID" or
  a 403, check for an unaccepted agreement in App Store Connect first, wait
  about 10 minutes after accepting, then resubmit (rule 4).

## Over-the-air updates

Most changes here are JavaScript, styles or images. Those can go straight to
the app testers already have, with no build and no TestFlight wait. A change
to the native side (a new native module, an SDK upgrade, the app icon or splash
image, most of `app.json`) still needs a build.

A phone can only take updates once it has a build that includes
`expo-updates`. Builds up to 77 don't.

The release pipeline publishes these on every merge (see "What a merge ships").
By hand, from a clean, up-to-date main:

```sh
bun run ota:publish --channel testflight --platform ios --message "What changed" --dry-run
bun run ota:publish --channel testflight --platform ios --message "What changed"
```

Without `--channel` it targets production iOS. The script stops when:

- you aren't on main's latest commit, or there are uncommitted changes
- no finished build has the same native code, so nobody could receive it
- the bundle doesn't point at the production backend

**When testers see it.** The app downloads an update in the background when it
opens and uses it the next time it starts cold. To see it straight away, open
the app, leave it open for about 30 seconds, close it fully and open it again.

**Undo.** `npx eas-cli update:rollback` puts the last update, or the version
inside the build, back.

**Rules.**

- Publishing reaches testers at once, like a release. Agents publish to
  production only when the user asks for it in that message.
- Use `bun run ota:publish`, not `eas update`. The plain command skips the
  `env` in `eas.json`, so the app would ship with no backend address.
- For changes to existing behavior, release the compatible app first, then
  Convex. New API requirements need a compatibility stage before the app update.

### How far back Convex can go

Don't roll production Convex back past the First Run save (#448, 2026-12-23).
The app names the account in every plan save (`expectedClerkId`), so a save that
waited offline can't land on whoever signed in meanwhile. An older server
refuses that argument, and the app doesn't retry without it: plan saves and the
Profile gender save would fail. Keep the bug report, tour and expiry functions,
and the arguments they accept, for installed apps that call them.

The same goes for the date an athlete trains for (#593). The app sends
`targetDate` with every plan save that has a date, and nothing in the app can
save again without it: production hides why a save was refused. So any rollback
keeps the optional `targetDate` argument on `completeIntake`, and the optional
`user_programs.targetDate` in the schema, because saved plans hold it.

The weights an athlete owns (#620) are saved the same way. Any rollback keeps
the optional `user_programs.homeWeights` in the schema, and on
`gpp_workout_sessions` the optional `ownedFit` in `rows` and `unfitted` in
`scalingSnapshot.prescriptions`: Convex refuses a schema that saved data
doesn't fit. Once an app that saves them has shipped, it also keeps
`userPrograms.setHomeWeights`, which that app calls.

Plans that fit their date add to both lists. A rollback keeps these optional
arguments, which the app sends: `strengthTrainingExperience` on `completeIntake`,
and `today` and `timezoneOffsetMinutes` on `completeReassessment` and
`getReassessmentStatus`. It keeps `user_programs.weekPlan` and
`user_programs.cycleStartedAt` in the schema, and the code that reads `weekPlan`
(`convex/weekPlan.ts`): a plan can have 3, 4 and 4 weeks, or no Build at all, and
older functions would show it 4 weeks of each phase. To stop making new plans
this way, have `completeIntake` save only the `targetDate` that `newPlanForDate`
returns, without its weeks, and start those plans on Build in week 1. Don't take
`newPlanForDate` out: it is also what checks and saves the date. A plan with a
date and no weeks gets weeks at its next check-in, so `blockAfterCheckIn`
(`convex/peakPlan.ts`) has to return `next` for it too. Saved plans go on as they
are, so keep the check-in that belongs to them: `blockAfterCheckIn` with that one
change, `pendingCheckIn` and `completeReassessment` (`convex/userPrograms.ts`).
The older ones start the next phase in order. For a saved plan of Build or Sharpen
alone that is a phase with no workouts, with another check-in due at once.
The app previews the plan with its own copy of the rule, so publish an update
without it as well.

**How a phone and an update are matched.** The runtime version is a
fingerprint of the native code (`fingerprint.config.js`). An update only
reaches builds with the same fingerprint, so it can't land on a build that
lacks a module it needs. The fingerprint also depends on
`EXPO_PUBLIC_APPLE_SIGN_IN`: without `1` the app drops the Apple entitlement and
gets a different one. The release scripts take the value from the channel's
`eas.json` profile. By hand, set it yourself:
`EXPO_PUBLIC_APPLE_SIGN_IN=1 npx expo-updates runtimeversion:resolve --platform ios`.

Crash reports from an update show minified code: its source maps aren't sent
to Sentry, because the upload token is only readable on EAS.
