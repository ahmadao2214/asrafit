# Release on merge: update, web, and a build only when needed

Status: draft, waiting for Azhar's OK. Written 2026-12-18 on branch `t3/update-first-release`.
(The root `SPEC.md` is the redesign spec, and code still points at it, so this lives beside it.)

## The answer first: do merges spend builds today?

**No.** Merging to main has not started a build since 16 November. Every build since then came from a `testflight-*` tag or a manual `eas workflow:run`. The GitHub checks that run on a merge are free.

What did cost money today is starting each release **twice**. A tag push and a manual run are two separate builds, and the tag's run doesn't appear for about a minute, so it looked like nothing had started:

| Attempt             | From the tag                    | From the manual run                      |
| ------------------- | ------------------------------- | ---------------------------------------- |
| 1 (commit 1e50781c) | build 79, errored               | build 80, errored                        |
| 2 (commit 9764a4e6) | build 82, cancelled after 6 min | build 81, **finished and on TestFlight** |

Two things the docs had wrong:

- **The plan isn't Free.** The Expo account is on **Starter** ($19 a month, $45 of build credit). An iOS build costs $2 and an Android build $1. There is no 15-build wall: Expo keeps building and bills the overage. The November cycle ran 24 iOS builds, $6 over the credit. "15 a cycle" is now our own limit.
- **Failed and cancelled builds can count.** Expo's usage counter charged errored build 80 and build 82, cancelled six minutes in. It did not charge build 79 (errored the same way), or the build cancelled before a worker picked it up. Treat any build that started as spent.

This cycle (13 Dec to 12 Jan): 5 iOS builds and 3 Android builds so far, about $13 of the $45 credit.

**Fixed in this branch already:** `docs/BUILDS.md` and `.eas/workflows/release-testflight.yml` now say a release starts **one way: push a tag**. Never also run it by hand. The docs also give the real plan and costs.

## What happens on a merge to main

One GitHub Actions workflow, `release-on-main.yml`. It costs nothing because the repo is public.

1. **Plan.** Work out what this merge needs:
   - **Native change?** Compare the commit's fingerprint (its runtime version) with the newest finished build on each channel: `testflight` for iOS, `preview` for Android. It's a native change if no build has that fingerprint. This is the same check `ota:publish` already makes.
   - **Does it reach the app at all?** If only docs, tests, Maestro flows, `landing/` or CI files changed, do nothing.
   - **Is the backend ready?** If the app calls a Convex function that production doesn't have, hold everything and say "Convex deploy needed". Convex deploys stay manual and need your yes each time.
2. **JS-only merge:**
   - Publish an update to `testflight` (iOS) and `preview` (Android) with `bun run ota:publish`. Its existing checks stay: clean current main, a matching build, and the right backend in the bundle.
   - Redeploy `app.asrafit.app`.
3. **Native merge:**
   - Redeploy the web app. It has no native side.
   - Hold the phone update, because no build could run it.
   - Ask for **one** iOS build by pushing a `testflight-<date>-<sha>` tag, the same single trigger as a manual release.
   - Android gets a notice only, unless you want it built too (question 3).

**Approvals.** Each step waits for you in a GitHub _environment_ with you as the required reviewer. It's one "Approve" button, and it works from the GitHub app on your phone:

- `app-update`: the phone updates
- `web`: the web deploy
- `ios-build`: a build, which costs $2

A JS merge shows one prompt with two boxes. A native merge adds the build box. If several merges queue up, only the newest waits for you and older pending runs are dropped, so you never approve stale code. Nothing goes to the `production` channel: it stays blocked until the sign-in cutover.

## Pieces

| Piece                                   | What it does                                                                                                                                                                                                                                                                                       | Tests                                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `scripts/release/plan.mjs`              | Takes the changed files, the head and base fingerprints, the matching builds and the backend check, and decides update / web / build / nothing, with a reason for each                                                                                                                             | Unit tests for each case: JS-only, native, docs-only, backend missing, superseded by a newer main                   |
| `scripts/release/deploy-web.mjs`        | The recipe used by hand today: build with the Clerk key from eas.json, smoke-test the export locally (the page renders and the bundle names the right Convex and Clerk), deploy, promote, promote the new production deployment again, check app.asrafit.app serves it, print the rollback command | Unit tests for the env assembly and the "which deployment holds the domain" logic. `--dry-run` stops before deploy. |
| `scripts/release/backend-check.mjs`     | Lists the `api.*` functions the app calls, compares them with production's function list, and names what's missing                                                                                                                                                                                 | Unit tests on fixtures                                                                                              |
| `scripts/ota/publish.mjs`               | Small changes: a CI mode where "main moved on" is a skip, not a failure                                                                                                                                                                                                                            | Existing tests plus the new mode                                                                                    |
| `.github/workflows/release-on-main.yml` | Plan, then three gated jobs. A PR that touches release files runs the plan in dry-run mode, with no secrets.                                                                                                                                                                                       | `scripts/ci/ci.test.mjs` checks the workflow wiring                                                                 |
| `docs/BUILDS.md`                        | How a merge ships, how to approve, how to roll back each piece                                                                                                                                                                                                                                     | —                                                                                                                   |

**Proof for the PR.** A terminal recording of `bun run release:plan -- --dry-run` on two real merges:

- #355 (a510544b), JavaScript only, prints: update + web, no build.
- #358 (9764a4e6), the Apple entitlement change, prints: web + one iOS build, update held.

The recording also shows the `deploy-web --dry-run` smoke test passing, and the workflow's dry-run job green on the PR.

## What I need from you

1. **OK on this spec**, plus answers to the questions below.
2. **Two keys**, added as GitHub secrets on the release environments:
   - An Expo robot token: https://expo.dev/accounts/amazinaz/settings/access-tokens
   - A Vercel token: https://vercel.com/account/settings/tokens

   I can't create either of these for you.

3. **For the backend check:** a production Convex deploy key, readable only by the approved release jobs. Without it, the pipeline can't see what production has, and a merge that needs a Convex deploy would break the app for testers.

## Questions for you

1. **Approvals:** is one tap per merge right? The alternative: merging itself is your yes for the update and the web deploy, and only builds wait for a tap. I recommend the tap for now, and dropping it once it has run cleanly for a couple of weeks.
2. **Should the pipeline push the build tag itself after your tap?** Recommended: yes. Risk: Expo doesn't document whether a tag pushed from GitHub Actions starts its workflow. We'd find out on the first real build. If it doesn't, the job prints the one command to run instead.
3. **Android:** does a native change also build Android ($1), or only post a notice? Android build 12 is already behind main since #358, so Android updates are held until a new Android build either way.
4. **The Vercel Git link** on `wanderfit-web-beta` deployed the raw template this morning. Should I disconnect it, so this pipeline is the only thing that deploys the web app?
5. **Budget:** keep our own limit at 15 iOS builds a cycle, or change it now that the real limit is money ($2 a build past $45)?

## Out of scope

- App features, `convex/`, the landing site (asrafit.app).
- The production sign-in cutover (#303/#304).
- Production Convex deploys, which stay manual.

`AGENTS.md` still says "15 a month (Free plan)". It's outside this task's files, so I've left it; I'll fix that line too if you say so.
