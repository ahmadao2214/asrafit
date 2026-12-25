---
name: verify-wander-fit
description: Drive the AsraFit web export the way an athlete does and capture evidence. Use when proving a UI change, checking sign-in, or running the local verification tracer.
---

# Verify AsraFit

This skill drives the static web export. It does not open a simulator. The same commands run on this machine and in GitHub Actions.

## Launch

From the repo root:

```bash
node scripts/verify/run.mjs all
```

`all` requires `EXPO_PUBLIC_CONVEX_URL_E2E` in the environment or in `.env.e2e`. It runs doctor, exports web to `dist-verify/` (or reuses it when it was built from this exact source and backend), and serves it on `127.0.0.1:4173`. Then it runs every flow under `.maestro/web/`. The flows are written in Maestro YAML, but Playwright runs them (`scripts/verify/pw-runner.mjs`), three at a time by default (`VERIFY_CONCURRENCY`). `VERIFY_ENGINE=maestro` runs them under the Maestro CLI instead, which needs Java 17. Native flows always use Maestro. Each flow gets a fresh persona, which is deleted after the flow whether it passed or not. Sign-in gets an onboarded persona made through `persona create`. The First Run gets only a new address and password, and makes the account through the UI; after the flow passes, the runner fails it unless `persona inspect` shows the saved GPP week 1 day 1 program and the first launch time. It then stops the server and writes `e2e-artifacts/web-results.json`. A missing URL is a failed check, not a signed-out pass. Name flows to run only those: `node scripts/verify/run.mjs all sign-in`.

`all` does not deploy. Never run `deploy` from a branch against the shared wander-fit-e2e dev deployment: it breaks CI runs that are using it. Use a preview deployment (below). To push this checkout's `convex/` functions and seed them:

```bash
node scripts/verify/run.mjs deploy
```

Without the preview variables, `deploy` runs `npx convex dev --once` against the wander-fit-e2e dev deployment only, through `CONVEX_DEPLOY_KEY_E2E` or `.env.e2e`. It never passes `--env-file`, and it restores `.env`, `.env.local` and `.gitignore` if the Convex CLI rewrites them. Then, only when the seed inputs have changed or the templates are missing, it runs `seed:seedAll`, which skips rows that already exist, and regenerates the program templates per category.

With `CONVEX_PREVIEW_DEPLOY_KEY_E2E` and `CONVEX_PREVIEW_NAME_E2E` (`pr-<number>` in CI) set instead, `deploy` runs `npx convex deploy --preview-create <name>` and then seeds it the same way. That is the PR's own preview deployment in wander-fit-e2e. The name is lowercased, with every other character turned into `-` and a 40-character cap. Deploying the same name again replaces that preview deployment with a new, empty one. `deploy` prints the new URL (`convex url: ...`) and writes it as the `convex_url` step output in CI. Later commands need it in `EXPO_PUBLIC_CONVEX_URL_E2E`, plus the same two preview variables. The key must be a preview key for wander-fit-e2e (`preview:<team>:wander-fit-e2e|...`). Setting both keys is refused. The project's default env vars for previews supply `CLERK_JWT_ISSUER_DOMAIN` (`npx convex@latest env default list --type preview --project wander-fit-e2e`). Without it, sign-in fails on a preview.

The signed-out screen is a separate command. It does not create a persona or submit:

```bash
node scripts/verify/run.mjs screen
```

With no e2e URL, `screen` bakes `https://wander-fit-e2e.invalid`. Ready on that path means the runner sees the First Run, taps `I have an account`, and sees the `sign-in-email-input` field.

The export sets `EXPO_NO_DOTENV=1`. It refuses to serve a bundle that contains `fleet-mallard-22.convex.cloud`, `accomplished-tapir-54.convex.cloud`, or a real Clerk secret (`sk_test_` or `sk_live_` followed by a token).

## Doctor

```bash
node scripts/verify/run.mjs doctor
```

Doctor checks the Clerk publishable key and that Clerk answers, that Chromium starts, the Convex host and its seeded data, and any server this checkout started. With `VERIFY_ENGINE=maestro` it checks Java and Maestro instead of Chromium. It prints whether the key is present. It does not print the key.

## Drive

Web flows: `.maestro/web/<flow>.yaml`, one entry file per journey. The entry sets `url:` and `runFlow`s `.maestro/journeys/<flow>.yaml`. Sign-in, evidence start, and evidence stop are shared subflows. See `.maestro/flow-layout.md`. Signed-out screen: `.maestro/sign-in-screen.yaml`.

```bash
node scripts/verify/run.mjs launch
node scripts/verify/run.mjs drive
```

`launch` and `drive` are manual pieces. `drive <url> <flow>` runs one web flow with the persona already in `e2e-artifacts/persona-latest.json`, and fails when an e2e URL is set and that file is missing. It does not create or delete the persona. `all` does both.

With no e2e URL, `screen` and `drive` use `.maestro/sign-in-screen.yaml`. That flow opens the signed-out screen, checks the welcome copy and the fields, taps the email field, and does not submit. `.maestro/web/sign-in.yaml` types the fresh persona, submits Sign In, waits for the Today workout card, opens Profile, and taps Sign out. The password stays in `e2e-artifacts/persona-latest.json` until the persona is deleted, and is not printed.

## Evidence

`e2e-artifacts/<flow>/web/` holds the screenshots, `commands.json`, `logs/runner.log`, `logs/console.log`, and the runner's `result.json`. The signed-out screen writes to `e2e-artifacts/sign-in-screen/web/`. The directory is gitignored. Cleanup must leave it in place.

The Maestro CLI's log records the typed text, including the persona password; the Playwright log does not. Either way, the runner replaces the password with `[redacted]` in every text file before it deletes the persona. Each flow records `startRecording/recording.mp4` in its evidence folder. A recording that can't start is logged and does not fail the flow.

## Cleanup

```bash
node scripts/verify/run.mjs cleanup
```

Cleanup kills the server pid recorded in `/tmp/wander-fit-verify.json`. It does not delete `e2e-artifacts/`.

```bash
node scripts/verify/run.mjs teardown
```

Teardown is for an interrupted run. It stops the server, redacts the password of the persona still in `e2e-artifacts/persona-latest.json` from the evidence, and deletes that persona.

## CI

`Web E2E (advisory)` is a required check on `main`, despite its name. It sums up a run in three parts:

1. `e2e-plan` in `.github/workflows/checks.yml` picks the flows and the backend. A pull request runs only the flows its files can affect, and none for a docs-only change or a draft: marking a draft ready runs them. A push to `main` runs them all, unless its pull request passed on exactly the same files and the backend didn't change. Then the flows that pull request left out wait for the nightly, which runs them all.
2. `.github/workflows/web-e2e-run.yml` deploys, exports once, and drives up to four shards. Each flow uploads one artifact (`e2e-web-<flow>`). Teardown always runs.
3. `scripts/verify/summary.mjs` writes the pass/fail table.

The backend is one of three modes (`selectBackendMode` in `scripts/verify/run.mjs`):

- **preview**: a pull request that changes Convex runtime code gets its own deployment, `pr-<number>`, and only the preview key.
- **shared**: any other pull request uses the wander-fit-e2e dev deployment and gets the dev key. It never deploys its own Convex code there.
- **dev**: pushes to `main` and manual runs deploy to that dev deployment.

Shared and dev runs wait in the one `e2e-backend` group. Fork pull requests skip the check.

A new flow under `.maestro/web/` needs its own upload step in `web-e2e-run.yml`. `scripts/verify/flows.test.mjs` fails until it has one.

## Users

```bash
node scripts/verify/persona.mjs help
```

`create`, `inspect`, `delete`, and `sweep` talk only to `wander-fit-e2e` (`.env.e2e`, `CONVEX_DEPLOY_KEY_E2E`, or a PR's preview through `CONVEX_PREVIEW_DEPLOY_KEY_E2E` and `--preview-name`) and the Clerk Backend API. They refuse the two app deployments named above. `create` writes the password to `e2e-artifacts/persona-latest.json` and prints the email. `delete` and `sweep` only remove `e2e.<timestamp>+clerk_test@example.com` and `e2e-<timestamp>-signup+clerk_test@example.com` addresses. Deleting an address that was never created does nothing.

## Feature map

Read `features/README.md`, then the feature file for the journey you are proving. A screen that never leaves `Loading...` is a failed doctor, not a product bug to paper over.
