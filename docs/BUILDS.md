# Builds and the EAS budget

iOS builds are the scarcest thing in this project. The Expo account is on the
**Starter plan** ($19 a month), which includes **$45 of build credit** per
cycle. Each iOS build costs **$2** and each Android build **$1**; past the
credit, Expo bills the overage (24 iOS builds in the November cycle cost $6
over). Expo does not stop builds at any number, so the limit of **15 iOS builds
a cycle** below is ours, not Expo's. The cycle resets on the **13th**. Cloud
simulator time is a separate budget (60 minutes a month, see
`scripts/sim/README.md`).

Until November 2026 every merge to main built and shipped to TestFlight. That
spent 21 builds in the three days from 13 to 15 November, so builds are now
deliberate.

**What is charged.** A build cancelled before a worker picks it up is free. A
build that errors, or is cancelled after it started, can be charged like a
finished one: on 2026-12-18 the errored build 80 and build 82, cancelled six
minutes in, were both counted. Treat every started build as spent.

## The rules

1. **Use an update when you can.** If only JavaScript, styles or images
   changed, publish an over-the-air update (below) instead of building.
2. **Merging to main never builds.** Merge as often as you like. GitHub
   Actions checks (Jest, typecheck, web E2E) are free and still run on every
   push.
3. **One release build a week, on Friday.** Batch everything merged that week
   into one TestFlight build for the co-founder. Skip the week if nothing
   changed for testers.
4. **Verify before you build.** Changes are proven on the local iPhone
   simulator, the web E2E suite, and unit tests. A TestFlight build is for
   the co-founder to use the app, not for us to find out whether it works.
5. **Never rebuild to fix an upload.** When the build succeeds and only the
   TestFlight upload fails (Apple agreements, certificates, App Store Connect
   outages), resubmit the same build:
   `npx eas-cli submit -p ios --id <build id> --profile testflight`.
6. **A PR build is the exception.** Build a PR branch only when the co-founder
   has to hold it on a phone before merge, and say so in the PR. It counts
   against the same 15.
7. **Agents never start a build.** No `eas build`, `eas workflow:run`, or
   `testflight-*` tag unless the user asks for that build in that message.
8. **Start a release one way: push a tag.** Never also run the workflow by
   hand. A tag push and a manual run are two separate builds (see below).

## Budget per cycle (13th to 12th)

| Use | Builds |
|---|---|
| Friday releases (4–5 a cycle) | 5 |
| Hotfix for a release that broke for testers | 2 |
| PR builds the co-founder must try before merge | 3 |
| Reserve (credentials, SDK upgrade, Apple surprises) | 5 |
| **Total** | **15** |

When the reserve is gone, only Friday releases build until the 13th.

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
and 80, then 81 and 82).

**Don't use `eas workflow:run` for releases.** It works on any workflow file
whatever its `on:` says, so nothing in the file stops it; the rule is this
page. It also resolves a branch name such as `--ref main` against your *local*
branch, which on 2026-12-18 was a month stale and nearly built a November app.
If you ever must run it by hand (the GitHub app is down), pass a full commit
SHA, check the "Using workflow file … at <sha>" line, and push no tag.

**A PR branch** builds the same way: push the branch, then tag its head commit,
e.g. `testflight-pr-358-9764a4e`. Say in the PR why it needed a build.

Check what's been used this cycle:

```sh
npx eas-cli build:list --platform ios --limit 30
```

or the usage page at https://expo.dev/accounts/amazinaz/settings/usage.

### The `testflight` profile

TestFlight builds use the `testflight` profile, not `production`. The
production profile is blocked by `scripts/release/env-check.mjs` until the
production sign-in cutover (`docs/PRODUCTION_AUTH_CUTOVER.md`) gives it a
`pk_live_` key and Sign in with Apple. `testflight` has the same backend and
the development sign-in, reads its stored variables from the `production` EAS
environment, and listens on its own update channel:

```sh
bun run ota:publish -- --channel testflight --message "..."
```

An update to `testflight` needs a clean, current main, like production. The
App Store release goes back to the `production` profile after the cutover.

## Before a release

- **Credentials.** The iOS distribution certificate and provisioning profile
  expire on **2026-11-18**. Renew them with `npx eas-cli credentials -p ios`
  (needs the Apple login) before the next release, or the build fails.
- **Apple agreements.** If an upload fails with "Unable to find Apple ID" or
  a 403, check for an unaccepted agreement in App Store Connect first, wait
  about 10 minutes after accepting, then resubmit (rule 5).

## Over-the-air updates

Most changes here are JavaScript, styles or images. Those can go straight to
the app testers already have, with no build and no TestFlight wait. A change
to the native side (a new native module, an SDK upgrade, the app icon or splash
image, most of `app.json`) still needs a build.

A phone can only take updates once it has a build that includes
`expo-updates`. Builds up to 77 don't.

From a clean, up-to-date main:

```sh
bun run ota:publish --message "What changed" --dry-run   # checks, publishes nothing
bun run ota:publish --message "What changed"
```

It publishes to production iOS. The script stops when:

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

### Pilot reporting and tour rollout

Before publishing clients that submit report context or claim a tour, deploy
the additive reporting and tour APIs, optional schema fields, indexes and
expiry job together with production approval. Keep the old reporting arguments
valid. Stage these additions separately from any changes that require newer
clients. Keep the email relay disabled until configured and tested.

Verify an older client can still submit a Profile or workout report, then
verify a new client can submit with `control`, report while signed out, and
claim and dismiss the tour. Use synthetic accounts on the test backend.
Verify the hosted privacy policy and the 90-day expiry job before releasing
the app. If the app rolls back, retain the compatible backend and expiry job
while updated clients remain in use.

### Gender field rollout (#293)

Each step needs production approval, in this order:

1. Publish the landing site and check `/privacy/2026-12-17` and
   `/terms/2026-12-17`. The app links to and records that revision.
2. Deploy Convex. It adds one optional field and `users.setGender`, with no
   data change. On an older server the plan still saves, but the gender answer
   is dropped and Profile shows a save error.
3. Update the App Store privacy answers: gender, linked to the athlete, used
   for app functionality, not for tracking. Update Play's data safety form too.
4. Release the app.

**How a phone and an update are matched.** The runtime version is a
fingerprint of the native code (`fingerprint.config.js`). An update only
reaches builds with the same fingerprint, so it can't land on a build that
lacks a module it needs. Check it with
`npx expo-updates runtimeversion:resolve --platform ios`.

Crash reports from an update show minified code: its source maps aren't sent
to Sentry, because the upload token is only readable on EAS.
