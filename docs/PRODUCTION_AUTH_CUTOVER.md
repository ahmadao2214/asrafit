# Production sign-in cutover (#303, #304)

The plan for moving the iPhone app from the Clerk development instance to a
production instance, without losing any athlete's plan, settings or History.
It also covers Sign in with Apple. **The switch has run:** production Convex
trusts only the production Clerk instance. TestFlight 84 and Android 14 were
built for it, and since December 21 the `preview`, `testflight` and `production`
profiles in `eas.json` all use its key with `EXPO_PUBLIC_APPLE_SIGN_IN=1`. The
rest of this page is the plan that led there and the way back. Another
production change, a data migration, a DNS change or a deletion each needs
Azhar's approval first.

Older builds, and an update exported with the development key, can't sign in.
The device checks for Apple, including Hide My Email, stay open in #304.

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

Clerk subjects are scoped to one instance. The database stores only the
subject in `users.clerkId`. Accepting two issuers could give one instance's
user access to the other instance's account, including deletion.

Keep exactly one issuer in `convex/auth.config.ts`. During a local rehearsal,
a WebSocket authenticated before the switch stayed authenticated after
Convex began refusing the same token on fresh connections. It could call
`users:createUser` under the old subject and block rollback. The app's First
Run save can call this mutation when it sees no user. The rehearsal invoked
it explicitly and did not test automatic behavior on installed clients.

Every app function that needs an identity must use `getActiveIdentity` in
`convex/authHelpers.ts` or a helper that calls it. It checks the session's
issuer against the current `CLERK_JWT_ISSUER_DOMAIN` on every call. If the
issuer is missing or different, the caller has signed-out access only.
This also prevents an old session from requesting deletion with the incoming
instance's credentials.

Keep keys, issuer URLs, user IDs and account mappings out of issues, PRs, chat
and logs. Where this guide names a value, it names the variable, not the value.

## What the repo enforces now

| Gate | Where | What it stops |
|------|-------|---------------|
| `eas-build-pre-install` hook | `package.json` → `scripts/release/env-check.mjs --eas-hook` | A **production** EAS build whose effective env (eas.json plus EAS environment variables) has a `pk_test_` key, a Clerk development host, no Convex URL, a verification backend, or Apple off. Other profiles skip it. |
| `bun run release:check-env` | `scripts/release/env-check.mjs` | The same check against an eas.json profile, before you tag a release. Set `CONVEX_CLERK_ISSUER` to the deployment's `CLERK_JWT_ISSUER_DOMAIN` to also prove the app and Convex trust the same Clerk instance. |
| Shared deployment | `scripts/release/env-check.mjs` (`sharedBackendProblems`), in the hook, `release:check-env` and `ota:publish` | **Fails** when the checked profile shares a Convex deployment with another eas.json profile that signs in with a different Clerk instance. The hook compares the build's effective env with eas.json. EAS environment variables for the *other* profiles are not visible to it, so check those by hand with `eas env:list`. |
| `bun run ota:publish` | `scripts/ota/publish.mjs` | A production update built with the wrong identity env, or onto a shared deployment as above. `--dry-run` reports it as a warning. |
| Single issuer | `convex/auth.config.ts` | Trusts only `CLERK_JWT_ISSUER_DOMAIN`. There is no transition issuer. |
| Apple gate | `lib/appleSignIn.ts`, `eas.json` | Apple shows on iPhone in both the First Run save sheet and returning sign-in when `EXPO_PUBLIC_APPLE_SIGN_IN=1`. Android and the web keep Google and email codes. |

The checks print variable names only, never values.

**Without the production values, production builds and production OTA updates
stop at the gate.** That is the intended safe failure. Don't bypass it quietly.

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
- Isolated: local `.env.local` and E2E (`wander-fit-e2e` project, never an app
  deployment), both on the development Clerk instance.
- Not isolated: the Android `preview` channel. `preview`, `testflight` and
  `production` share the production Convex deployment and Clerk instance. A
  profile that moves to another instance needs its own deployment first; the
  release checks fail until it has one.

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
   directory while writes are paused. On the forward switch stop on any match.
   On rollback require the original directory state for every exclusion.
   Verify the original issuer, subject and owner against the private pre-switch
   snapshot and confirm the same Convex row. An originally absent subject must
   still be absent. Stop on incomplete comparisons, disputed ownership or any
   unexpected change. Once the issuer passes, the lookup uses only the
   subject. A reused ID could expose another athlete's History. Repeat the dry
   run with the reviewed file. Stop on errors, unexpected counts or `ready: false`.
5. Only with migration approval and the server pause below in effect, pass the
   same arguments to the internal mutation `migrations:applyIdentityMapping`.
   It repeats all checks and patches only `users.clerkId` in one transaction.
   Excluded rows stay unchanged. Stop if the full table exceeds 8,192 users or
   any transaction limit. Never split the file. Keep arguments out of shell history and logs.

Duplicate accounts: if an athlete already made a second production account
before their import, stop and handle it by hand. Never merge two rows
automatically.

## Server pause for cutover and rollback

**Before installing this guard**, explicitly stage `IDENTITY_CUTOVER_PAUSED=0`
and `IDENTITY_CUTOVER_ACCESS=open` on each deployment intended to serve normal
traffic. Include development, test, preview defaults and production. Check the
active issuer. Missing settings deny private reads and writes, MCP access and
webhook processing. Never override an existing freeze or automatically set
these values from a release workflow. Test on an isolated deployment first.
The verification runner initializes only disposable numbered PR previews in
the E2E project. Its batch refuses conflicting values. Stage shared E2E
and serving deployments separately before merging or deploying this code.

1. Install the approved guard with the current issuer. Confirm normal access
   with a returning fixture before scheduling the move. Block external traffic and
   freeze account changes at both Clerk instances. Set the Convex deployment
   variable `IDENTITY_CUTOVER_PAUSED=1` before the final snapshot.
   Confirm maintenance and set `IDENTITY_CUTOVER_ACCESS=closed`. Only the
   exact value `1` permits the internal mapping mutation in either direction.
   The read-only dry run can run at any time.
2. Confirm a current session sees no private data. Use configuration checks,
   read-only probes and the isolated rehearsal results to verify write denial,
   blocked sign-up and HTTP 503 for MCP requests and Clerk webhooks. The pause leaves
   public catalogs available. It does not cancel requests already running or
   stop internal jobs. Wait for in-flight actions, including account deletion,
   MCP and webhook processing, and scheduled `purgeAthleteRecords` retries to
   finish before mapping. Each purge batch resolves the subject again. Stop
   if you cannot confirm the drain.
3. Keep the pause set while applying the mapping and switching the one issuer,
   webhook secret and deletion key. Confirm the effective auth configuration
   has switched. On any mismatch keep the pause set. Reconcile pending webhook
   deliveries by source instance and subject. A 503 requests a retry but
   does not guarantee delivery.
4. While paused, put the [verification record](#who-each-setting-lets-in)
   in `IDENTITY_CUTOVER_ACCESS` privately. Check its exact destination issuer,
   subject and **original** Convex user ID against the reviewed pair. Set
   `IDENTITY_CUTOVER_PAUSED=0` explicitly. Only that founder can read the
   selected account views. Check plan, History and opt-out on the selected
   build. Use read-only checks of fresh and retained sessions, the effective
   configuration and the isolated fixture results to confirm write, deletion,
   MCP and webhook protections. Never attempt a live account deletion or send
   a deletion webhook as a probe. Exercise deletion only on isolated synthetic
   fixtures with the Clerk deletion endpoint stubbed. Reassert maintenance
   immediately if any result is unexpected.
5. For rollback, repeat maintenance and drain before reversing the mapping.
   Repeat step 4 with the original issuer, original subject and same row.
   To resume normal service in either direction, confirm the chosen issuer,
   client and recovery path, complete private webhook reconciliation and
   obtain sign-off. Raise and verify the pause, replace the record with
   `IDENTITY_CUTOVER_ACCESS=open`, then set `IDENTITY_CUTOVER_PAUSED=0`.
   Check reads and writes before lifting external restrictions.

### Who each setting lets in

`convex/authHelpers.ts` reads both settings on every call.

| Settings | Athlete traffic |
| --- | --- |
| `IDENTITY_CUTOVER_PAUSED=1` | Closed, whatever the access setting says. Only this value unlocks the mapping mutation. |
| `IDENTITY_CUTOVER_PAUSED=0` and `IDENTITY_CUTOVER_ACCESS=open` | Open, for the one configured issuer. |
| `IDENTITY_CUTOVER_PAUSED=0` and a verification record in `IDENTITY_CUTOVER_ACCESS` | One pinned account can read its own plan, History and settings. Every write, account creation and deletion stays blocked. |
| Anything else, including a missing or malformed value | Closed |

The verification record is one JSON object with exactly `mode` (`"verify"`),
`issuer`, `subject` and `userId`. The last three are the destination issuer, the
destination Clerk subject and the original Convex user ID. The session must
match the issuer and subject, and the subject must resolve to exactly one
`users` row with that ID. Keep the record in deployment settings, never in the
repo.

`CLERK_JWT_ISSUER_DOMAIN` must also be set to the exact origin, over HTTPS and
with no trailing slash, or traffic is closed whatever the table says. The
record's `issuer` must equal it.

In every mode except open, MCP requests and the Clerk webhook return 503, and
MCP discovery returns 404.

### Disposable rehearsal

Run `bash scripts/progression/run.sh --cutover` with Node 22 and the local
Convex binary used by the progression test. The launcher creates a fresh
loopback database and two synthetic identity providers. It exercises signed
HTTP requests and retained WebSockets across both mappings and reopening.
Loopback uses HTTP, so MCP remains disabled even in open mode. The
identity transition suite tests the positive MCP control with an HTTPS
fixture issuer. The loopback test never uses a Clerk account. Real provider callbacks, the installed release
and recovery clients, old-client retirement, backups and the complete
directory collision check still need separate proof.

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

Use a dedicated disposable Convex preview with two Clerk development
instances standing in for "old" and "new". Keep branch functions off the
shared E2E backend and live app deployments.

1. Old instance: create athletes for email code, Google, Apple, and Apple with
   Hide My Email. Each saves a First Run plan and logs one workout, so each has
   History.
2. Keep a signed-in WebSocket subscribed to the old profile. Export and import
   with `external_id`. Follow the server pause, mapping and issuer switch above
   on the fixture deployment.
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

4. Rehearse each sign-in method separately. Raise maintenance and confirm
   all private reads are denied. Pin just that fixture's destination issuer,
   subject and original row, then set the pause to `0`. Sign in, check the
   program, History and settings, sign out, relaunch and repeat. Confirm no
   second row. Verify denial for another athlete and the previous verifier
   on both fresh and retained sessions. Restore maintenance before changing
   the pin. Repeat this cycle for each fixture after rollback as well.
5. Confirm the old build cannot create an empty account, read private data,
   write or delete after the switch. Test fresh HTTP and WebSocket connections
   and the retained socket. Verify that it stayed connected, call
   `users:createUser` explicitly, and confirm no second row and a ready reverse
   dry run. Use synthetic accounts and a stub for any deletion probes.
6. Repeat the pause for rollback. Restore the original IDs and verify the
   recovery build. Check that a retained new-instance socket is now refused.
7. Cancel Apple and Google sheets and go offline mid-sign-in: the First Run
   draft is kept and nothing is created.
8. After rollback verification, use a separate isolated Convex fixture
   configured for the new Clerk instance. Verify that a fresh sign-up saves
   its first workout.

## Corrections from the local rehearsal

`convex/__tests__/identityTransition.test.ts` replays the ID change against
in-memory Convex fixtures (no Clerk or deployment). It reads
through the real `getCurrentUser`, `getCurrentUserProgram`, `getHistory` and
`/clerk-webhook`. Run `bun run test -- identityTransition.test.ts` to exercise
the internal query and mutation in memory, including rollback.

1. **Retained connections.** In the loopback rehearsal with synthetic
   issuers, fresh requests failed with the old token while an open socket
   could still create a second user before the guard. The reverse mapping
   refused that occupied destination without writing. Keep the server guard
   in place through rollback and retire obsolete clients before mapping.
2. **The mapping window.** Until the issuer changes, a session from the old
   issuer would still pass the issuer check. The server pause closes this
   gap. Resolve any unexpected rows by hand before rollback.
3. **Without the mapping, a returning athlete starts over.** Confirmed: new ID,
   no row, `createUser` makes a second empty account and the opt-out and terms
   don't carry over. The production key must not reach athletes before the
   mapping is complete.
4. **Duplicate accounts.** `users.by_clerk` is not unique.
   The mutation refuses the whole file if the new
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
6. The in-memory test verifies an inactive session is refused before any
   deletion request reaches Clerk. Real Clerk tokens, provider import and
   social account linking still need rehearsal.

## Cutover checklist

1. Obtain approval for each live change. Put development and preview clients
   on an isolated backend. Verify the effective environment, callbacks,
   webhook signature and deletion key against one issuer per deployment.
2. Rehearse the exact ID mapping, rollback and update on fixtures. Prepare
   an approved candidate and a recovery build. Verify the candidate requires
   a fresh sign-in and preserves each returning athlete's program, settings,
   opt-out and History. Include Apple relay users.
3. Require the update. Confirm adoption and block obsolete clients, including
   cached web sessions. Follow the server pause and drain above. Take a
   recoverable snapshot and check the mapping for missing and duplicate IDs.
   Stop on any mismatch.
4. Only with migration approval, import the verified users, apply the exact
   mapping and change issuer, webhook secret and deletion credentials together.
   Keep the pause in place until the app and backend agree. Then follow the
   controlled verification step above.
5. Run `bun run release:check-env` with `CONVEX_CLERK_ISSUER`. Verify a fresh
   sign-in, original History and account isolation on the selected build
   (#305). Confirm old sign-ins fail, including MCP OAuth tokens. Assistant
   workout opt-in stays on the row. MCP stays closed during the pause and
   requires an HTTPS `CLERK_JWT_ISSUER_DOMAIN` plus open identity cutover.
   Before reopening, follow `docs/ASSISTANT_DATA_ACCESS.md` to publish the
   dated terms and privacy pages and check Clerk OAuth client setup, consent
   and resource audience with disposable accounts. Reconcile buffered webhook
   events by issuer and ID before resuming traffic. Keep invitations on hold
   through #189.

## Rollback

Repeat the server pause and drain before reversing anything. Check for newly
created rows, conflicting IDs and pending deletions. Resolve exceptions. From
the saved file, swap `oldId` and `newId` for every pair, keeping each `userId`.
Repeat the dry run and approval checks before applying the reverse mapping.
Restore the previous issuer, webhook, deletion key and matching client
configuration.
Follow the same controlled reopening step. Verify the recovery build and
original accounts before resuming writes.
Keep both provider accounts intact throughout recovery.
