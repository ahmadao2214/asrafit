# Release on merge: update, web, and a build only when needed

Status: approved by Azhar on 2026-12-18 with the decisions below. Written 2026-12-18 on branch `t3/update-first-release`.
(The root `SPEC.md` is the redesign spec, and code still points at it, so this lives beside it.)

## Decisions (2026-12-18)

1. **Merging is the yes** for the phone update and the web deploy. Neither waits for a tap. Only builds wait.
2. **After the tap, the pipeline pushes the build tag itself.** The tag stays the only way a build starts. If Expo's run doesn't show up within a few minutes, the job fails and prints the one command to run. It never also starts a manual run.
3. **A native change builds Android too, under the same tap** ($1). Android is Azhar's own test phone, so without a build its updates would stay held for good.
4. **The Vercel Git link on `wanderfit-web-beta` is disconnected** (done 2026-12-18). The pipeline is now the only thing that deploys app.asrafit.app.
5. **Budget: stay inside the $45 credit.** That is 15 iOS ($30) plus 15 Android ($15) builds a cycle. The build prompt shows what the cycle has spent so far. Friday-only releases end, because builds now happen only when native code changes.

GitHub environments: `release` (main only, no reviewer) holds the Expo, Vercel and Convex keys, and `native-build` (main only, Azhar reviews) gates both builds.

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

One GitHub Actions workflow, `release-on-main.yml`, on every merge and hourly. It costs nothing because the repo is public. It compares main with what is live on each channel and on the web (the commit behind the newest update or build, and the commit recorded on the live deployment), not with the previous commit, so nothing is lost when a docs-only merge follows an app change.

1. **Plan.** Work out what this merge needs:
   - **Native change?** Compare main's fingerprint (its runtime version) with the finished builds on each channel: `testflight` for iOS, `preview` for Android. It's a native change if no build has that fingerprint.
   - **Does it reach the app at all?** If only docs, tests, Maestro flows, `landing/` or CI files changed, do nothing.
   - **Is the backend ready?** If the app calls a Convex function that production doesn't have, hold everything and say "Convex deploy needed". Convex deploys stay manual and need your yes each time.
2. **JS-only merge:**
   - Publish an update to `testflight` (iOS) and `preview` (Android) with `bun run ota:publish`. Its existing checks stay: clean current main, a matching build, and the right backend in the bundle.
   - Redeploy `app.asrafit.app`.
3. **Native merge:**
   - Redeploy the web app. It has no native side.
   - Hold the phone update, because no build could run it.
   - Ask for one build per platform by pushing `testflight-<date>-<sha>` and `android-preview-<date>-<sha>` tags, the same single trigger as a manual release.

**Approvals.** See Decisions: merging is the yes for the update and the web deploy. A build waits for Azhar's tap in the `native-build` environment, which works from the GitHub app on his phone. If several merges queue up, only the newest waits and older pending runs are dropped. Nothing goes to the `production` channel: it stays blocked until the sign-in cutover.

## Pieces

| Piece                                   | What it does                                                                                                                                                                                                                                                                                                | Tests                                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `scripts/release/plan.mjs`              | Takes the changed files, the head and base fingerprints, the matching builds and the backend check, and decides update / web / build / nothing, with a reason for each                                                                                                                                      | Unit tests for each case: JS-only, native, docs-only, backend missing, superseded by a newer main                   |
| `scripts/release/deploy-web.mjs`        | The recipe used by hand today: build with the Clerk key from eas.json, smoke-test the export locally (the page renders and the bundle names the right Convex and Clerk), deploy with the commit recorded on the deployment, promote it, check app.asrafit.app serves this build, print the rollback command | Unit tests for the env assembly and the "which deployment holds the domain" logic. `--dry-run` stops before deploy. |
| `scripts/release/backend-check.mjs`     | Lists the `api.*` functions the app calls, compares them with production's function list, and names what's missing                                                                                                                                                                                          | Unit tests on fixtures                                                                                              |
| `scripts/ota/publish.mjs`               | Small changes: a CI mode where "main moved on" is a skip, not a failure                                                                                                                                                                                                                                     | Existing tests plus the new mode                                                                                    |
| `.github/workflows/release-on-main.yml` | Plan, then update, web, and an approval gate before the build tags; hourly catch-up runs never build. A PR that touches release files runs the plan in dry-run mode, with no secrets.                                                                                                                       | `scripts/release/release-workflow.test.mjs` checks the wiring                                                       |
| `docs/BUILDS.md`                        | How a merge ships, how to approve, how to roll back each piece                                                                                                                                                                                                                                              | —                                                                                                                   |

**Proof for the PR.** A terminal recording of `node scripts/release/plan.mjs --base <parent> --fingerprints base --dry-run` on two real merges:

- #355 (a510544b), JavaScript only, prints: update + web, no build.
- #358 (9764a4e6), the Apple entitlement change, prints: web + one iOS build, update held.

The recording also shows the `deploy-web --dry-run` smoke test passing, and the workflow's dry-run job green on the PR.

## Keys

Three keys go in the `release` environment's secrets, so only jobs on main can read them: `EXPO_TOKEN` (an Expo robot token), `VERCEL_TOKEN`, and `CONVEX_DEPLOY_KEY_PROD`. The Convex key is for the backend check, which reads production's function list.

## Out of scope

- App features, `convex/`, the landing site (asrafit.app).
- The production sign-in cutover (#303/#304).
- Production Convex deploys, which stay manual.

`AGENTS.md`'s EAS builds section is updated in this PR to match.
