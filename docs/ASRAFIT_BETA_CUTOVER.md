# AsraFit beta cutover

**Pending operations.** Both target aliases returned 404 before assignment. A merge changes source files only. Obtain production approval before assigning domains, changing service settings, deploying or redirecting traffic. Keep the current URLs usable until both new ones pass the checks below.

| Existing Vercel project, identified by its working host | Target alias | Public content |
| --- | --- | --- |
| `wanderfit-beta.vercel.app` | `asrafit-beta.vercel.app` | Static site from `landing/` |
| `wanderfit-web-beta.vercel.app` | `asrafit-web-beta.vercel.app` | Expo web export from `dist/` |

## Prepare both projects

1. Verify the owning Vercel team and project IDs against the working deployments. Record each deployment's immutable URL, assigned domains, redirect settings and current origin allowlists privately. Keep these two known-good deployments available. The live landing release predates its import into this repo, so an older Git checkout may restore a different design.
2. Add each target as a second domain on the corresponding **existing** project. Leave both old domains serving their original projects. Check that each new alias serves the intended deployment over HTTPS without Vercel login protection. If a target is unavailable or points elsewhere, stop here. Keep the working hosts and links in circulation. Choose an approved alternative or keep the current URLs, then regenerate all affected links, metadata and QR codes before shipping.
3. On the production Convex deployment serving the two forms, allow both origins in `LANDING_ORIGIN` alongside any other approved entries. Use `https://wanderfit-beta.vercel.app,https://asrafit-beta.vercel.app` with no trailing slashes. Verify OPTIONS responses on both `/waitlist` and `/contact` for each origin. A successful HTTP status alone is insufficient. Check that `Access-Control-Allow-Origin` matches the requesting origin. Avoid broadening access to a wildcard.
4. Keep the same Clerk application, Convex deployment and OAuth provider integrations. Allow both web origins and the actual return URLs in Clerk and any applicable Google or Apple web settings. Check Clerk domain restrictions, allowed redirect URLs and any origin checks. Web sign-in returns to its initiating origin. Keep the registered native `wanderfit://oauth` callback, existing schemes, app IDs, APK and TestFlight invite. Browser cookies, local storage, signup tokens and draft plans are origin-specific. Expect some people to sign in again. Avoid forcing a redirect during an active sign-in or while users have unsaved drafts.
5. Inspect `EXPO_PUBLIC_SITE_URL` for web and mobile release environments. Unset a stale override or update it to `https://asrafit-beta.vercel.app`. This value is inlined at export or update time. Already installed clients may continue opening the old landing host.

## Release order

Publish the policy that covers both old and updated clients. Keep the disclosure about approximate location until older clients have retired and PostHog settings are verified. Before releasing an app with signed-out reporting or tour hints, follow the [backend compatibility checks](BUILDS.md). Confirm signed-out expiry is installed before accepting any reports.

1. Run the [landing checks](../landing/README.md#local-checks) and normal release checks. Publish the matching privacy and terms pages on both landing aliases first, keeping the current homepage, install links and native invitations in place. Keep the rest of the live release's files too, because its older policy and support pages still load `/assets/favicon.svg` and `/assets/apple-touch-icon.png`, which this repo no longer stores. Verify the version and content returned by both legal URLs against the checkout and the acceptance version in `lib/legal.ts`. Keep the existing web and mobile bundles in service if any page is missing or stale. Verify the new web project only after the policy checks pass. For a static Vercel upload, stage the approved web export only and copy the repository's [vercel.web.json](../vercel.web.json) to its root as `vercel.json`. The fallback serves `index.html` for client routes after real files. Check that JS, fonts and images still return their own content types. Keep this rewrite out of the landing project. Do not upload source maps, environment files or the repository root.
2. On the new web alias, reload a valid deep link such as a saved workout with a query string, sign in using an approved test account, refresh, then sign out. Verify email and enabled single sign-on methods on both hosts. Check the browser console for origin or callback failures. Test a clean session and an existing session.
3. Only after the new web alias works, release the static landing files to the landing project. Stage public HTML (including the five subdirectories), stylesheets, `contact.mjs`, fonts and licenses, referenced assets, both flyer files, `robots.txt` and `sitemap.xml`. Exclude tests, scripts, documentation, dotfiles, credentials and local project state. No Expo build is needed for this site.
4. Verify both hosts before redirecting. On the landing page use `/?preview=1&ref=gym-flyer` for the no-write signup check. Visit `/#access`, try the exercise clips in both themes, open the embedded terms and privacy policy, and verify the standalone policy links. Open `/support?topic=delete_account` and check the preselection **without submitting**. A hosted support form is live. Check the canonical URL, social image, sitemap and both flyer formats. Scan the desktop code on iPhone and Android. Confirm that `/#access` shows the matching install option first, with the other links available. Scan the flyer separately and verify `?ref=gym-flyer` before printing.

## Keep old links working

The previous checked-in flyer encoded `https://wanderfit.app/?ref=gym-flyer`. The Vercel aliases alone cannot forward that address. Check whether any copies were distributed and whether the team controls that domain. If it is controlled, retain its existing routing or forward it to the verified landing host with the same path and query. If it is unavailable, replace affected flyers. Do not assume ownership of the domain.

Leave the old hosts attached as working aliases if redirects are unavailable or would disrupt login. When the new sites are verified and existing sessions can move, use a temporary **307** redirect from each old host to its own target. Use Vercel's domain redirect with path and query preservation or the following host-specific project rule. This example is for the landing project. For web, substitute both web hostnames and retain its SPA rewrite. Never redirect every host on a project.

```json
{
  "redirects": [
    {
      "source": "/:path*",
      "has": [{ "type": "host", "value": "wanderfit-beta.vercel.app" }],
      "destination": "https://asrafit-beta.vercel.app/:path*",
      "permanent": false
    }
  ]
}
```

Check the first response's `Location` and final page with these read-only requests. Preserve each path and query, allow no loop, and confirm the new hosts do not redirect back. Verify `#access` in a browser because fragments never reach the server.

```sh
curl -sSIL 'https://wanderfit-beta.vercel.app/?ref=gym-flyer'
curl -sSIL 'https://wanderfit-beta.vercel.app/support?topic=delete_account'
curl -sSIL 'https://wanderfit-web-beta.vercel.app/history?from=bookmark'
```

## Roll back

Remove the old-to-new redirects first. Restore the recorded good deployments on the original projects and verify the old landing, install, support and sign-in routes. Keep the new aliases attached to working versions for already shared links and printed flyers. If needed, temporarily redirect **new to old** with path and query intact only after confirming the reverse redirects are gone. Retain both origins in Clerk and Convex while either receives traffic. Keep serving the matching policy versions for bundles still in use. Restore the previous release environment overrides before exporting again. No database migration, user deletion, native rebuild or change to the invite or APK is part of this rollback.
