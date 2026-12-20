# Production sign-in cutover (#303, #304)

The plan for moving the iPhone app from the Clerk development instance to a
production instance, without losing any athlete's plan, settings or History.
It also covers Sign in with Apple. **The production switch has not run.** A production
change, a data migration, a DNS change or a deletion each needs Azhar's
approval first.

The development Clerk instance now allows `wanderfit://oauth`. Both checked-in
profiles keep `EXPO_PUBLIC_APPLE_SIGN_IN=0` while Apple verification is open
in #304. Use an isolated candidate with Apple enabled to test the provider,
including Hide My Email and a fresh sign-in to the same program and History.
Production builds and updates still require Apple to be enabled.

## Require the update before moving accounts

Azhar chose to retire old clients. Require the update and a fresh sign-in.
Keep the current issuer until a returning test athlete has installed the
replacement, signed in again and passed the account continuity check in a
rehearsal. Block older clients before mapping any IDs. Rehearse this for the
web app and cached tabs too. Changing the App Store version alone cannot
retire an installed client.

**Stop before any live switch.** The mapping, retirement evidence, provider
configuration and a release candidate still need review. A test build, DNS
change, migration or production release needs separate authorization.

### Why one deployment can't trust both Clerk instances

An earlier draft added a second, "transition" issuer to `convex/auth.config.ts`.
It is removed and must not come back. `convex/__tests__/identityTransition.test.ts`
shows why (tests named "UNSAFE (dual issuer)"):

- Convex finds users by token `subject` only, never by issuer. With two issuers
  trusted, an old build's dev ID either reaches nothing (after the mapping) and
  creates an empty row that blocks rollback, or reaches a rolled-back athlete's
  data.
- `deleteMyAccount` from an old build after the mapping calls Clerk's
  production API for the dev ID, gets 404, treats it as already deleted, and
  purges by the dev ID: the athlete is told their account is gone while their
  migrated data and their production Clerk account both stay.
- Anyone who signs up on the development instance (open sign-up) could reach
  production data paths.

So `convex/auth.config.ts` trusts exactly one issuer, `CLERK_JWT_ISSUER_DOMAIN`,
and a test fails if a second issuer variable appears there.

Keep keys, issuer URLs, user IDs and account mappings out of issues, PRs, chat
and logs. Where this guide names a value, it names the variable, not the value.

## What the repo enforces now

| Gate | Where | What it stops |
|------|-------|---------------|
| `eas-build-pre-install` hook | `package.json` → `scripts/release/env-check.mjs --eas-hook` | A **production** EAS build whose effective env (eas.json plus EAS environment variables) has a `pk_test_` key, a Clerk development host, no Convex URL, a verification backend, or Apple off. Other profiles skip it. |
| `bun run release:check-env` | `scripts/release/env-check.mjs` | The same check against an eas.json profile, before you tag a release. Set `CONVEX_CLERK_ISSUER` to the deployment's `CLERK_JWT_ISSUER_DOMAIN` to also prove the app and Convex trust the same Clerk instance. |
| Shared deployment | `scripts/release/env-check.mjs` (`sharedBackendProblems`), in the hook, `release:check-env` and `ota:publish` | **Fails** when the checked profile shares a Convex deployment with another eas.json profile that signs in with a different Clerk instance (today: preview on the dev instance, production on the production instance, one deployment). The hook compares the build's effective env with eas.json. EAS environment variables for the *other* profiles are not visible to it, so check those by hand with `eas env:list`. |
| `bun run ota:publish` | `scripts/ota/publish.mjs` | A production update built with the wrong identity env, or onto a shared deployment as above. `--dry-run` reports it as a warning. |
| Single issuer | `convex/auth.config.ts` | Trusts only `CLERK_JWT_ISSUER_DOMAIN`. There is no transition issuer. |
| Apple gate | `lib/appleSignIn.ts`, `eas.json` | Apple shows on iPhone in both the First Run save sheet and returning sign-in when `EXPO_PUBLIC_APPLE_SIGN_IN=1`. Android and the web keep Google and email codes. |

The checks print variable names only, never values.

**Until the production values are in place, production builds and production
OTA updates stop at the gate.** That is the intended safe failure. To ship
before the cutover, Azhar has to decide it and change the gate on purpose. Don't
bypass it quietly.

## Map of the identity setup

Fill this in privately (password manager or the private ops note), not here.

- App client: `eas.json` `production.env` plus any EAS environment variables
  for `production`. The CLI applies the profile values last. Compare
  `eas env:list production` with the file and update the checked-in profile
  as well as any dashboard values.
- Web beta: Vercel project env (`EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`,
  `EXPO_PUBLIC_CONVEX_URL`).
- Clerk production instance: Frontend API host (custom domain
  `clerk.<domain>`, coordinate with #252 and #258), allowed redirect URLs,
  social connections, JWT template `convex`.
- Convex production deployment: `CLERK_JWT_ISSUER_DOMAIN`,
  `CLERK_WEBHOOK_SECRET` (webhook in `convex/http.ts`), Clerk secret key used
  by account deletion and `scripts/clerk-cleanup.ts`.
- Isolated: local `.env.local`, preview (dev Clerk), E2E (`wander-fit-e2e`
  project, never an app deployment). Today preview and production share one
  Convex deployment. Before production uses a new Clerk instance, preview (and
  the web beta, if it stays on the dev instance) must move to its own Convex
  deployment. The release checks fail until it has.

## Production Clerk instance

1. Create the production instance in the same Clerk application. Production
   instances need a domain you own: add the DNS records Clerk lists (Frontend
   API CNAME `clerk.<domain>`, plus the email records). DNS change: needs
   approval.
2. Sign-in methods: email verification code, Google, Apple. Same settings as
   the dev instance (no passwords, sign-up allowed from the app).
3. Google: production instances need your own Google OAuth client. Authorized
   redirect URI: the one Clerk shows for the production instance.
4. Apple: needs your own Apple credentials (Services ID, Key ID, Team ID,
   private key) from the Apple Developer account. Return URL: the one Clerk
   shows. Turn on email relay: add Clerk's sending domain to Apple's
   "Sign in with Apple for Email Communication", so Hide My Email addresses
   receive mail. **Unverified:** whether Apple returns the same user and the
   same relay address to the production instance. Apple's user identifier and
   Hide My Email address are scoped to the developer team behind the Services
   ID. If the dev instance used Clerk's shared Apple credentials and production
   uses ours, Apple will likely return a different identifier and a different
   relay address, so nothing links by email. Prove this with a real Apple
   account in the rehearsal before relying on it.
5. Allowed redirect URLs (native SSO): `wanderfit://oauth` (from
   `lib/oauthRedirect.ts`). Add the web beta origin for web OAuth.
6. JWT template named `convex` (same claims as dev).
7. **Account linking:** keep Clerk's default, which links a social sign-in to
   an existing account only when the email is verified on both. Do not turn on
   anything broader. Convex never matches users by email: `users.clerkId` is
   the only key (`convex/users.ts`), and invitations match only verified
   emails.
8. Webhook: endpoint `https://<convex-site>/clerk-webhook` (see
   `convex/http.ts`), events as on dev. Put its signing secret in the Convex
   production env as `CLERK_WEBHOOK_SECRET`.

## Existing athletes keep their accounts

Clerk user IDs belong to an instance. An athlete moved to the production
instance gets a **new** `user_…` ID, so Convex would not find their `users`
row (keyed by `clerkId`) and would start them over. That must not happen.

Plan (needs approval: it is a data migration):

1. Export the dev instance's users (Clerk dashboard or Backend API). Include
   each user's ID, verified emails and linked providers.
2. Import them into the production instance with Clerk's user import, setting
   `external_id` to the old dev user ID. Email users then sign in with a code
   to the same address. Google users should link by verified email on first
   social sign-in (Clerk's own rule above); unverified until rehearsed with a
   real account. Apple users, Hide My Email above all, may **not** link: see
   the Apple note in "Production Clerk instance". Treat every Apple athlete as
   unlinked until the rehearsal proves otherwise, and plan a by-hand path for
   them.
3. Keep a recoverable, private Convex snapshot and the verified import mapping.
   Prepare `pairs` of `{userId, oldId, newId}` from them. Pin each exact Clerk
   ID pair to the original Convex `users._id` as `userId`. Never match by email
   or name. Confirm ownership in Clerk separately. Convex cannot verify that a
   destination belongs to the same person.
4. Run the internal query `migrations:dryRunIdentityMapping` with `{pairs}`.
   It returns `ready` and counts for `matched` and `unmatched`. Investigate
   every omission against the snapshot. Only intentionally excluded rows may
   appear in the optional `unmatchedUsers` array. Pin each exclusion to its
   snapshot pair of `{userId, clerkId}` through rollback. Before each switch,
   compare every excluded Clerk ID against the complete incoming Clerk user
   directory while writes are paused. Stop if any ID exists there or if the
   comparison is incomplete. Convex checks only the subject, so a reused
   ID could expose another athlete’s History. Repeat the dry run with the
   reviewed file. Stop on errors, unexpected counts or `ready: false`.
5. Only with migration approval, pass the same arguments to the internal
   mutation `migrations:applyIdentityMapping`. It repeats all checks and
   patches only `users.clerkId` in one transaction. Excluded rows stay
   unchanged. Stop if the full table exceeds 8,192 users or any transaction
   limit. Never split the file. Keep arguments out of shell history and logs.

Duplicate accounts: if an athlete already made a second production account
before their import, stop and handle it by hand. Never merge two rows
automatically.

## Old installs

Builds already on phones have the dev key in their JavaScript bundle. Two
corrections to the earlier draft:

- **An OTA update does change a build's sign-in.** `EXPO_PUBLIC_` values are
  inlined into the bundle at export, so a production-channel update exported
  with the live key moves every production build on that runtime version to the
  production instance at its next launch, old ones included, mid-session.
  Builds on an older runtime version get no update and keep the dev key until
  they are retired. `ota:publish` refuses a production update with a dev key or
  onto a shared deployment, so no production OTA goes out before the cutover.
- **Old builds can't be served by trusting the old issuer.** That path is
  removed (see "Why one deployment can't trust both Clerk instances").

Keep a compatible recovery build available. Expiring a TestFlight build is
irreversible. Before retiring it, rehearse rollback with a supported replacement.

## Rehearsal (isolated fixtures, before production)

Run against a Convex deployment in the `wander-fit-e2e` project and two Clerk
development instances standing in for "old" and "new". Never against an app
deployment.

1. Old instance: create athletes for email code, Google, Apple, and Apple with
   Hide My Email. Each saves a First Run plan and logs one workout, so each has
   History.
2. Export and import into the new instance with `external_id`; run the mapping
   mutation on the fixture deployment.
3. Load the new fixture build's effective environment and set
   `CONVEX_CLERK_ISSUER` from the **fixture** deployment's `CLERK_JWT_ISSUER_DOMAIN`.
   Check the issuer privately with the command below. It exits 1 for a missing
   key or mismatch. The production preflight deliberately rejects this test
   backend and development key.

   ```sh
   node --input-type=module -e '
     import { clerkFrontendApi } from "./scripts/release/env-check.mjs"
     const host = clerkFrontendApi(process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY)
     if (!host || process.env.CONVEX_CLERK_ISSUER !== "https://" + host) process.exit(1)
   '
   ```

4. With the new instance, for every method: returning sign-in lands on the same
   program, History and settings; sign-out, relaunch and sign in again; no
   second `users` row. Fresh sign-up saves its first workout. Two athletes
   can't see each other's data.
5. Confirm the old build cannot create an empty account, read, write or
   delete after the switch. Confirm an old token also fails on the web.
6. Rehearse rollback with the recovery build and restore the original IDs.

7. Cancel Apple and Google sheets and go offline mid-sign-in: the First Run
   draft is kept and nothing is created.

## Corrections from the local rehearsal

`convex/__tests__/identityTransition.test.ts` replays the ID change against
in-memory Convex fixtures (no Clerk or deployment). It reads
through the real `getCurrentUser`, `getCurrentUserProgram`, `getHistory` and
`/clerk-webhook`. Run `bun run test -- identityTransition.test.ts` to exercise
the internal query and mutation in memory, including rollback.

1. **Old installs lose their data once the mapping runs.** Convex looks users
   up by `subject` only and ignores the issuer. If the deployment trusted the
   old issuer too, an old build's token would be accepted, but its subject is
   still the dev ID, so it sees no account, plan or History. Its fallback
   (`createUser`) then makes an empty row under the dev ID. This is why the
   dual-issuer path was removed. Retire older builds before mapping.

2. **That empty row blocks the rollback.** The reverse mapping finds a row
   already on the dev ID and refuses the entire operation. Resolve rows
   created after the mapping by hand before rollback.
3. **Without the mapping, a returning athlete starts over.** Confirmed: new ID,
   no row, `createUser` makes a second empty account and the opt-out and terms
   don't carry over. The production key must not reach athletes before the
   mapping (or the `external_id` lookup) is live.
4. **Duplicate accounts.** `users.by_clerk` is not unique and every lookup uses
   `.first()`. The mutation refuses the whole file if the new
   ID already has a row, two old IDs map to one new ID, one old ID appears
   twice, pairs chain through each other, an old ID has no row or has two rows.
   Re-running a finished mapping is refused too, so it is safe to retry.
   Unpaired rows are reported and left alone.
5. **Webhooks.** A deployment holds one `CLERK_WEBHOOK_SECRET`, so only one
   instance's `user.deleted` is accepted; the other's gets 401 and is dropped
   after Clerk's retries. After the mapping, a dev `user.deleted` purges
   nothing (the row moved). But after a rollback, or for an athlete left
   unpaired, a dev `user.deleted` accepted by this deployment purges the
   athlete. Keep "never delete either instance's users during the transition"
   strict, and don't run `scripts/clerk-cleanup.ts` on the dev instance until
   the transition ends.
6. A mocked deletion through an old client left the mapped account intact
   while telling the athlete the deletion succeeded. Verify the old token is
   refused before any deletion request reaches Clerk. Real token handling,
   provider import and social account linking remain unverified.

## Cutover checklist

1. Obtain approval for each live change. Put development and preview clients
   on an isolated backend. Verify the effective environment, callbacks,
   webhook signature and deletion key against one issuer per deployment.
2. Rehearse the exact ID mapping, rollback and update on fixtures. Prepare
   an approved candidate and a recovery build. Verify the candidate requires
   a fresh sign-in and preserves each returning athlete's program, settings,
   opt-out and History. Include Apple relay users.
3. Require the update. Confirm adoption and block obsolete clients, including
   cached web sessions. Pause account creation, deletion, writes and webhook
   processing for the switch. Drain scheduled `purgeAthleteRecords` retries
   first. They look up the old Clerk ID on each batch and could leave a
   partially deleted account after a move. Take a recoverable snapshot and
   check the mapping for missing and duplicate IDs. Stop on any mismatch.
4. Only with migration approval, import the verified users, apply the exact
   mapping and change issuer, webhook secret and deletion credentials together.
   Do not admit new signups while the app and backend disagree.
5. Run `bun run release:check-env` with `CONVEX_CLERK_ISSUER`. Verify a fresh
   sign-in, original History and account isolation on the selected build
   (#305). Confirm old sign-ins fail, including MCP OAuth tokens. Assistant
   consent stays on the row. Keep MCP disabled until the new issuer passes
   the adult check for `MCP_ADULT_VERIFIED_ISSUER`. Reconcile buffered webhook
   events by issuer and ID before resuming traffic. Keep invitations on hold
   through #189.

## Rollback

Pause traffic first. Check for newly created rows, conflicting IDs and pending
deletions. Resolve exceptions and drain purge retries. From the saved file,
swap `oldId` and `newId` for every pair, keeping each `userId`. Repeat the dry
run and approval checks before applying the reverse mapping. Restore the
previous issuer, webhook, deletion key and matching client configuration.
Verify the recovery build and original accounts before resuming writes.
Keep both provider accounts intact throughout recovery.
