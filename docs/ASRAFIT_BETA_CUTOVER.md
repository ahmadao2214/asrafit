# AsraFit beta cutover

Use [asrafit.app](https://asrafit.app) for the landing site and [app.asrafit.app](https://app.asrafit.app) for the web app. Each legacy Vercel host now sends a temporary 307 to its corresponding domain. Registration, DNS and project attachment, production settings, deployment, redirects and releases need separate approval. A merge alone does not publish either site.

| Existing Vercel project, identified by its working host | Target host | Public content |
| --- | --- | --- |
| `wanderfit-beta.vercel.app` | `asrafit.app` | Static site from `landing/` |
| `wanderfit-web-beta.vercel.app` | `app.asrafit.app` | Expo web export from `dist/` |

## Baseline on December 17, 2026, before registration

- Both Vercel projects had one verified production domain each, the beta URLs above, with no redirects. The team had no custom domains. The registry had no record for `asrafit.app` or `wanderfit.app`. DNS returned NXDOMAIN for both apexes, their `www` and `app` hosts. Neither provisional AsraFit Vercel URL served a site.
- The landing page, flyer referral, web app and web history bookmark returned 200 over HTTPS. Privacy, terms, refunds, support and deletion returned 200 with the old product name. Both `2026-12-16.1` policy paths returned 404. **Do not release a bundle that records this revision until both exact documents are live.**
- The TestFlight invite returned 200 with “Asra Fit”. The preview APK returned 200 after two redirects. Keep both destinations until replacements are approved. The current download is build 8, separate from the privately tested build 11.
- Both forms returned 204 with wildcard CORS on OPTIONS from both origins. This does not verify submission. No site URL override was listed on either Vercel project or in EAS preview or production at project or account scope.

## Domain attachment on December 17, 2026

Vercel registered `asrafit.app` and attached each host to the project above. Both old hosts stayed active without redirection. The registry lists `ns1.vercel-dns.com` and `ns2.vercel-dns.com`. The initial zone had apex and wildcard ALIAS records and three CAA records, with no MX or TXT records. Both targets served valid Let's Encrypt certificates. Auto-renew is off. Vercel reported contact verification pending on December 17. Confirm the registrant email by December 31, 2026 at 13:10 UTC. Renew manually before December 17, 2027 to retain the domain.

Read-only checks matched the old and new homepages, public pages, assets, web sign-in, a history bookmark and the retired callback. The deletion topic was preselected. The initial deployments still lacked both dated policies and the desktop QR handoff. The active Clerk development instance retained `wanderfit://oauth`, but reported the old display name used by its email templates. No sign-in, submission or session migration was inferred from those checks.

## Landing release on December 17, 2026

The [rename](https://github.com/ahmadao2214/asrafit/issues/252) and [domain migration](https://github.com/ahmadao2214/asrafit/issues/258) share a release checklist. Before redirection, both landing aliases served the AsraFit page, install links, assets, signup, support, deletion and December 16 draft policies. All 19 sampled paths on each host returned 200 over HTTPS and matched the staged files byte for byte. The desktop QR decoded to `https://asrafit.app/#access` and the flyer to `https://asrafit.app/?ref=gym-flyer`. The web project retained its prior deployment. Both web aliases reached Sign in. Authenticated sessions and installed labels were still unverified at that point.

One approved synthetic signup and one general support request from `asrafit.app` each returned 200. Convex stored one free beta signup with source `gym-flyer` and one open request with topic `support`. No deletion request was submitted. Both test records remain in production.

The old landing domain now uses a temporary Vercel **307** to `asrafit.app`. All 27 paths tested reached the expected file in one hop, including both policy revisions, legacy assets, repeated query parameters and encoded spaces. Chrome retained `#access` and opened the install dialog. To undo this redirect with approval, clear the redirect target and status on the existing `wanderfit-beta.vercel.app` domain, leave both aliases attached and recheck direct responses.

## Web release on December 17, 2026

The web-only release (`1b572804`) came from the December 15 source at `b962e791`. A local export reproduced all 93 public files from the prior deployment byte for byte. The release added the AF launch animation, Welcome, icons and AsraFit metadata. New consent now links to and records `2026-12-16.1`. The previous web app had recorded November 22 while opening unversioned pages. No prior records changed. Check older installed clients separately.

Before redirection, both web aliases served the same release directly. The package retained the previous SPA fallback and older lazy-loaded files for existing tabs. The packaged icon links include their content hashes as query parameters. All 196 HTTPS checks across both hosts matched the staged responses, including the icon URLs, history bookmark, Sign in and callback. Chrome reached Welcome and Sign in with motion on and off. Sign-in, First Run, app tour and Settings legal passed against the separate test backend on the newer branch. These tests cannot establish production session continuity across origins.

Before enabling the redirect, we signed in with the shared test account on each live host. The session survived refresh on both. The account had no live program, so Profile was unavailable. We used **Use a different account** on the plan preview and verified that both sessions stayed signed out after reload. No plan or consent was saved. The Profile sign-out button and third-party login providers still need separate checks.

The old web domain now sends a **307** to `app.asrafit.app`. All 105 HTTPS checks reached the expected bytes in one hop. Tests included the sign-in and callback routes, a history bookmark, repeated and encoded query values, scripts, fonts and icons. All 27 landing redirect checks passed again. Sessions and drafts remain origin-specific. Visitors may have to sign in again, and the new host cannot read a draft saved on the old host.

To roll back web routing with approval, clear the redirect target and status on `wanderfit-web-beta.vercel.app` and verify direct responses on both aliases. If the release itself needs rollback, restore the previous web deployment on the same project with approval. Check both aliases, including the history bookmark and callback, then recheck the consent links and version. Keep the landing redirect independent.

The December 17 production Convex function inventory lacked `assistantAccess.allow`, `assistantAccess.revoke`, `assistantAccess.status`, `onboarding.claimAppTour`, `onboarding.finishAppTour`, `/bug-report`, `feedback.recordSignedOutBug` and `feedback.expireSignedOutBugs`. Complete the [compatibility rollout](BUILDS.md#pilot-reporting-and-tour-rollout) before deploying a full export from the newer branch.

The November 22 terms and privacy policy predate the versions in Git. Preserve the original files byte for byte under `/terms/2026-11-22` and `/privacy/2026-11-22` on subsequent deployments. Copy them from the verified release before replacing it. Preserve the existing static routing and add explicit routes for dated directories with and without a trailing slash. Check both versions against their source files.

## Remaining release checks

- The approved [AF design](https://github.com/ahmadao2214/asrafit/issues/253) shipped on the web. Android preview 11 used the artwork with the old launcher name. Verify the updated installed label on both platforms, the Home Screen artwork, iPhone cold launch and TestFlight listing on the next separately approved builds.
- The December 17 preview environment check passed. Production still uses a development Clerk instance and has Apple sign-in disabled. Follow the [production sign-in plan](PRODUCTION_AUTH_CUTOVER.md) before a production build or update. Keep the current APK and TestFlight destinations until replacement is authorized.

## What keeps its old name

The Expo display name and web name are AsraFit. New binaries use the new launcher name. Keep the bundle and package IDs, signing keys, EAS project, update URL, fingerprint policy, channels, native callback, Clerk instance, age checks, draft keys and MCP identifiers intact. GitHub now uses [ahmadao2214/asrafit](https://github.com/ahmadao2214/asrafit) and the T3 project title is AsraFit. Keep the existing local checkout paths, private package name, test backend, historical decisions and test fixtures. WanderFit is the legal operator in the existing terms and privacy documents. Preserve the body of each revision.

Check App Store Connect, TestFlight, Play Console, Clerk sender name, codes and email templates, provider consent screens and the external pilot guide before invitations. Use **AsraFit** as the product name. Verify the seller and any reply-to mailbox independently. Do not promise a new mailbox or change the legal entity. Update support, privacy, account deletion and invite URLs only after verification. Confirm the installed label and icon on both platforms with the next separately approved build. An OTA cannot change the launcher label.

## Prepare both projects

1. Verify the owning Vercel team and project IDs against the working deployments. Record each deployment's immutable URL, assigned domains, redirect settings and current origin allowlists privately. Keep these two known-good deployments available. An older Git checkout may omit the November policies and legacy asset aliases.
2. Confirm registration, registrar contact verification, nameservers and DNS control. Save the zone including MX, SPF, DKIM, DMARC, CAA and any provider verification records. Preserve those records. Use the records Vercel gives for each hostname and verify independent DNS answers, certificate names and expiry. The .app TLD requires working HTTPS from the first visit. Add each target as a second domain on the corresponding **existing** project. Leave both old domains serving their original projects. Check that each new alias serves the intended deployment over HTTPS without Vercel login protection. If a target is unavailable or points elsewhere, stop here. Keep the working hosts and links in circulation. Choose an approved alternative or keep the current URLs, then regenerate all affected links, metadata and QR codes before shipping.
3. On the production Convex deployment serving the two forms, allow both origins in `LANDING_ORIGIN` alongside any other approved entries. Use `https://wanderfit-beta.vercel.app,https://asrafit.app` with no trailing slashes. Verify OPTIONS responses on both `/waitlist` and `/contact` for each origin. A successful HTTP status alone is insufficient. Check that `Access-Control-Allow-Origin` matches the requesting origin. Avoid broadening access to a wildcard.
4. Keep the same Clerk application, Convex deployment and OAuth provider integrations. Allow both web origins and the actual return URLs in Clerk and any applicable Google or Apple web settings. Check Clerk domain restrictions, allowed redirect URLs and any origin checks. Web sign-in returns to its initiating origin. Keep the registered native `wanderfit://oauth` callback, existing schemes, app IDs, APK and TestFlight invite. Browser cookies, local storage, signup tokens and draft plans are origin-specific. Expect some people to sign in again. Avoid forcing a redirect during an active sign-in or while users have unsaved drafts.
5. Inspect `EXPO_PUBLIC_SITE_URL` for web and mobile release environments. Unset a stale override or update it to `https://asrafit.app`. This value is inlined at export or update time. Already installed clients may continue opening the old landing host.

## Prepare the candidate locally

For the canonical release, set `landingUrl` to `https://asrafit.app` and the web channel URL to `https://app.asrafit.app/` in `landing/config.mjs`. Set `DEFAULT_SITE_URL` in `lib/legal.ts` to `https://asrafit.app`. Keep the TestFlight and APK URLs. From the repository root run

```sh
node scripts/brand-assets/build.mjs --check
node landing/scripts/sync-homepage.mjs
node landing/scripts/generate-flyer-qr.mjs
node landing/scripts/sync-homepage.mjs --check
bun run test -- landing/ lib/__tests__/legal.test.ts lib/__tests__/storeConfig.test.ts
```

Review the generated files. The desktop QR must decode to `https://asrafit.app/#access` and both print files to `https://asrafit.app/?ref=gym-flyer`. Keep referral and UTM parameters out of authentication callbacks. Verify the existing beta links remain usable before distributing new ones.

## Release order

Publish the policy that covers both old and updated clients. Keep the disclosure about approximate location until older clients have retired and PostHog settings are verified. Before releasing an app with signed-out reporting or tour hints, follow the [backend compatibility checks](BUILDS.md). Confirm signed-out expiry is installed before accepting any reports.

1. Run the [landing checks](../landing/README.md#local-checks) and normal release checks. Publish the matching privacy and terms pages on both landing aliases first, keeping the current homepage, install links and native invitations in place. Keep the rest of the live release's files too, because its older policy and support pages still load `/assets/favicon.svg` and `/assets/apple-touch-icon.png`, which this repo no longer stores. Verify the version and content returned by both legal URLs against the checkout and the acceptance version in `lib/legal.ts`. Keep the existing web and mobile bundles in service if any page is missing or stale. Verify the new web project only after the policy checks pass. For a static Vercel upload, stage the approved web export only and copy the repository's [vercel.web.json](../vercel.web.json) to its root as `vercel.json`. The fallback serves `index.html` for client routes after real files. Check that JS, fonts and images still return their own content types. Keep this rewrite out of the landing project. Do not upload source maps, environment files or the repository root.
2. **Before enabling redirects**, check each web host directly. Once the redirect is active, both addresses reach the canonical origin. On the new web alias, reload a valid deep link such as a saved workout with a query string, sign in using an approved test account, refresh, then sign out. Verify email and enabled single sign-on methods on both hosts. Check the browser console for origin or callback failures. Test a clean session and an existing session.
3. Only after the new web alias works, release the static landing files to the landing project. Stage public HTML (including the five subdirectories), stylesheets, `contact.mjs`, fonts and licenses, referenced assets, both flyer files, `robots.txt` and `sitemap.xml`. Exclude tests, scripts, documentation, dotfiles, credentials and local project state. Include `sw.js`. Keep the deployment's `immutable` cache header on `/assets/exercises/(.*)`, and give the hashed fonts the same header with a route on `^/fonts/[^/]+\.[0-9a-f]{16}\.woff2$` before `handle: filesystem`. Never give `sw.js` or `index.html` a long cache. No Expo build is needed for this site.
4. Verify both hosts before redirecting. On the landing page use `/?preview=1&ref=gym-flyer` for the no-write signup check. Visit `/#access`, try the exercise clips in both themes, open the embedded terms and privacy policy, and verify the standalone policy links. Open `/support?topic=delete_account` and check the preselection **without submitting**. A hosted support form is live. Check the canonical URL, social image, sitemap and both flyer formats. Scan the desktop code on iPhone and Android. Confirm that `/#access` shows the matching install option first, with the other links available. Scan the flyer separately and verify `?ref=gym-flyer` before printing.

## Keep old links working

The previous checked-in flyer encoded `https://wanderfit.app/?ref=gym-flyer`. The Vercel aliases alone cannot forward that address. Check whether any copies were distributed and whether the team controls that domain. If it is controlled, retain its existing routing or forward it to the verified landing host with the same path and query. If it is unavailable, replace affected flyers. Do not assume ownership of the domain.

Keep the old hosts attached. Both redirects are configured at the Vercel domain level. If replacing a domain redirect with a project rule, use a host-specific temporary **307** and verify the path and query before retiring the original rule. This example is for the landing project. For web, substitute both web hostnames and retain its SPA rewrite. Never redirect every host on a project.

```json
{
  "redirects": [
    {
      "source": "/:path*",
      "has": [{ "type": "host", "value": "wanderfit-beta.vercel.app" }],
      "destination": "https://asrafit.app/:path*",
      "permanent": false
    }
  ]
}
```

Before switching the landing origin, use an approved test submission on each form and verify it arrived with the correct referral or topic. The December 17 checks above cover this switch. Do not submit a real deletion request. Exercise each legal route, both dated policies, both flyer formats and the web bookmark on each host. Record the time, status, first Location and final URL. Test repeated and encoded query values as well as the simple cases below. Stop on any lost query, unexpected host or policy mismatch.

Check the first response's `Location` and final page with these read-only requests. Preserve each path and query, allow no loop, and confirm the new hosts do not redirect back. Verify `#access` in a browser because fragments never reach the server.

```sh
for host in wanderfit-beta.vercel.app asrafit.app; do
  for route in / /privacy /terms /privacy/2026-12-16.1 /terms/2026-12-16.1 /refunds /support /delete-account; do
    curl --max-redirs 3 -fsSIL "https://$host$route"
  done
done
curl -sSIL 'https://wanderfit-beta.vercel.app/?ref=gym-flyer&utm_source=gym%20A&tag=1&tag=2'
curl -sSIL 'https://wanderfit-beta.vercel.app/support?topic=delete_account'
curl -sSIL 'https://wanderfit-web-beta.vercel.app/history?from=bookmark&tag=one&tag=two&v=hello%20world&next=%2Fprofile%3Fa%3D1%26b%3D2'
curl -sSIL 'https://wanderfit-web-beta.vercel.app/sign-in?next=%2Fhistory'
```

## Full cutover rollback

Remove the old-to-new redirects first. Restore the recorded good deployments on the original projects and verify the old landing, install, support and sign-in routes. Keep the new aliases attached to working versions for already shared links and printed flyers. If needed, temporarily redirect **new to old** with path and query intact only after confirming the reverse redirects are gone. Retain both origins in Clerk and Convex while either receives traffic. Keep serving the matching policy versions for bundles still in use. Restore the previous release environment overrides before exporting again. No database migration, user deletion, native rebuild or change to the invite or APK is part of this rollback.
