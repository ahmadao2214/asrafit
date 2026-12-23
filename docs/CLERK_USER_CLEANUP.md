# Clerk User Cleanup

The Clerk **Development** instance (`electric-leopard-75`) is capped at 100 users. When it fills up,
every new sign-up in local development and tests fails. The released app uses the production
instance and isn't affected. `scripts/clerk-cleanup.ts` finds and deletes junk users in bulk.

Don't run it while accounts are still being moved between Clerk instances (#303). See
[Production sign-in cutover](PRODUCTION_AUTH_CUTOVER.md).

## Setup

Put the Development secret key (`sk_test_...`, from dashboard.clerk.com → WanderFit → Development →
API keys) in `.env.local` as `CLERK_SECRET_KEY`. `.env.local` is gitignored; never commit the key.
The script refuses to run with anything other than an `sk_test_` key.

## Usage

```bash
npx tsx scripts/clerk-cleanup.ts                     # dry run: table + count vs. the 100 cap
npx tsx scripts/clerk-cleanup.ts --delete            # delete every flagged user
npx tsx scripts/clerk-cleanup.ts --pick              # choose users by number ("1-5, 9" or "flagged")
npx tsx scripts/clerk-cleanup.ts --delete --keep someone@example.com
npx tsx scripts/clerk-cleanup.ts --delete --skip-convex-users   # leave users with Convex rows alone
npx tsx scripts/clerk-cleanup.ts --env-file ../wander-fit-app/.env.local
```

`--delete` and `--pick` always print the list first and only delete after you type the exact phrase
shown (e.g. `delete 37 users`). They need an interactive terminal.

Without a terminal (e.g. asking Claude Code from your phone): a dry run prints a confirmation code
for exactly the users `--delete` would remove with the same options, like `36-9f1c04ab`. Re-run with
the same options plus `--delete --confirm <code>`. The code covers each selected user's id, last
sign-in and whether they have a Convex row, so it refuses if the set of selected users changed, or if
any of them signed in or gained/lost a Convex row since the dry run. New sign-ups that aren't flagged
don't affect it.

A user is flagged when any of these hold (logic in `lib/clerkCleanup.ts`):

| Reason | Rule |
|---|---|
| +clerk_test email | any address contains `+clerk_test` |
| test/disposable domain | `example.com/.net/.org`, `.test`/`.invalid`/`.localhost` TLDs, mailinator etc. |
| test-like email | local part has a whole word like `test`, `fake`, `dummy`, `demo`, `asdf` |
| never signed in | `last_sign_in_at` is null |
| no sign-in after sign-up | only sign-in was within 10 min of account creation |
| no verified email | no address has `verification.status === "verified"` |

Accounts younger than 24 h are never flagged for the two sign-in rules, so someone signing up right
now isn't caught. `claude-test-1792639039+clerk_test@example.com` (the shared automated-test account)
is always kept, as is anything passed with `--keep`.

## Convex rows left behind

This script does **not** delete a user's row in the Convex `users` table. Clerk's `user.deleted`
webhook does (`POST /clerk-webhook` in `convex/http.ts`), but only on a deployment that holds that
instance's webhook secret. The script reads the dev deployment's `users` table with `npx convex data users`
(read-only) and reports:

- which flagged / deleted Clerk users still have a Convex row (`Convex` column, and a list after deleting)
- Convex rows whose `clerkId` no longer exists in Clerk at all ("already orphaned")

It never modifies Convex.

### Removing them

Orphaned rows are harmless to sign-ups, so there's no rush. `internal.users.purgeAthleteRecords`
deletes an athlete's rows, in batches. It has no dry run and doesn't check Clerk, so use only ids from
the script's orphan list.

**The purge can't be undone, and on the wrong deployment it deletes real athletes.** The script compares
one Clerk instance with one Convex deployment. If the two don't belong together, every live athlete is
listed as orphaned.

1. Find the deployment the script read: `CONVEX_DEPLOYMENT` in its env file (`.env.local`, or the
   `--env-file` you passed). A value already set in your shell wins over the file.
   Use that name, without its `dev:` prefix, as `<name>` below. A bare `npx convex run` can pick a different one. Never use `--prod`.
2. Check that it trusts the development Clerk instance:
   `npx convex env get CLERK_JWT_ISSUER_DOMAIN --deployment <name>` must name `electric-leopard-75`.
   If it doesn't, stop.
3. Look at the orphan count. If most rows are orphaned, stop: the script probably compared the wrong pair.
4. Back up: `npx convex export --path ~/convex-backup.zip --deployment <name>`. Keep the file outside
   this repo. It holds athletes' data and the repo is public.
5. For each orphan:
   `npx convex run --deployment <name> users:purgeAthleteRecords '{"clerkId":"user_..."}'`.

It refuses accounts that own trainer data. Those stay a manual job.

## Legacy invitations

`clientInvitations` rows are matched by email, and `users.email` can be edited by the athlete. The purge deletes invitations only for the address Clerk verified, which it has when the athlete deletes their own account in the app. A deletion that arrives through the webhook carries no email, so that athlete's invitations stay. Remove them by hand once you have confirmed the address.
