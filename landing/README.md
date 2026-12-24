# AsraFit beta site

[The landing page](https://asrafit.app/) and [the web app](https://app.asrafit.app/) use separate Vercel projects. Each old Vercel address redirects to the matching AsraFit domain. See [Domains and rollback](#domains-and-rollback).

Merging here doesn't publish the landing page. That is a separate manual deploy, described in [Publish](#publish). The web app does deploy when a merge to main changes it (`docs/BUILDS.md`).

## Preview locally

From the repository root, run `python3 -m http.server 4174 --directory landing`.

- Open [the signup preview](http://localhost:4174/?preview=1&ref=gym-flyer), choose **Get beta access**, select a role and enter a test email. Choose a pricing preference and press **Continue**. The three choices lead to the web app, TestFlight and the Android APK.
- Open [the support preview](http://localhost:4174/support/?preview=1&topic=delete_account) to try the account deletion request. **Support preview only works on localhost or loopback.** A hosted support form sends a real request even with `?preview=1`.
- The homepage skips signup on HTTP, inside a frame, or with `?preview=1` or the older `?motion-lab=1` flag. A top-level HTTPS preview without those flags can submit to the production endpoint.

## Maintain the release

`index.html` contains the deployed ASRAFIT workout demo, planner, chalkboard mode, signup dialog, policy dialogs and installation links. It loads Barlow and Plus Jakarta Sans from `fonts/`, the demo's code and data from `assets/demo/`, and the exercise videos and pictures from `assets/exercises/`. Don't paste files into the page as `data:` text: phones re-download text inside the page on every visit, and `speed.test.mjs` fails above 1 KB. Keep both font licenses. The standalone policy and support pages use `styles.css`, `legal.css` and the Archivo font. `config.mjs` and `qr.mjs` feed the two scripts below and aren't loaded by any page. Keep only files a page, a script or the printed flyer uses.

- Run `bun landing/scripts/build-demo.mjs` after changing anything in `demo/`, or when the app changes its sports, positions, planner, exercises or fist bump. It reads the app's own code, writes `demo/data.json`, puts two hashed bundles in `assets/demo/` and points `index.html` at them. Commit everything it changes. The second bundle, the burning ball, only downloads when a visitor scrolls near it.
- `demo-data.mjs` sets the order of the demo sports and which athlete stays with each one. `demo/clips.json` lists each lift's clips for both athletes on both boards. The clips are drawings of the app's own figure, 30 frames a second. Clips and pictures in `assets/exercises/` are named after the first 16 characters of their SHA-256 hash.
- The page can show things the app does not do. Visitors can throw the burning ball or hold the runner, and the app only shows the picture. Keep the copy from promising it.
- The homepage fonts are cut down to the characters the page uses, and named after their hash like the clips. To change the page's text to use a new character, cut both fonts again from the full files and rename them, or the character falls back to Arial.
- `sw.js` opens the homepage on a second visit from the phone, then fetches a fresh copy, with the files it preloads, for the next visit. So a release shows on the second visit after it goes live. It keeps hashed fonts, posters and the demo's code, and leaves clips, policy pages and the forms to the network. It doesn't run on localhost, so local edits show on reload. To change what it keeps, bump the cache names in it. To switch it off, publish a `sw.js` that only calls `self.registration.unregister()`.
- Change install destinations in `config.mjs`. Keep the existing TestFlight invite and APK until a replacement is available.
- Edit policies in `privacy/`, `terms/`, `refunds/` and `delete-account/`. The product and the operator are both AsraFit from revision `2026-12-18`. Earlier revisions name WanderFit as the operator and stay as published. These drafts still need attorney review. Keep the original documents at `/terms` and `/privacy` for older apps that save version `2026-12-16`. Each revision needs a new pair of directories under `terms/<version>/` and `privacy/<version>/`. Preserve published copies. Update both version lines, their cross-links, the site navigation, the links above the original documents, the sitemap, `policyVersion` in the sync script and `LEGAL_VERSIONS.termsVersion` in `lib/legal.ts`. Publish and check both new URLs before releasing an app that records that revision.
- Run `node scripts/brand-assets/build.mjs --check` to verify the native artwork. Run `node landing/scripts/sync-homepage.mjs` to copy the app, favicon and touch icons and refresh the inline marks, metadata, sitemap, robots file, embedded policies, links and desktop QR code. The code opens `https://asrafit.app/#access` on the phone with its platform first, without submitting signup details. Commit the generated homepage. The static host needs no build step.
- Run `node landing/scripts/generate-flyer-qr.mjs` to refresh **both** `assets/flyer-qr.svg` and `assets/flyer-qr.png`. They encode `https://asrafit.app/?ref=gym-flyer`. The optional arguments are the landing origin and campaign name, in that order. The generator uses the repo's `pngjs` development dependency.
- Change the landing origin and web channel together with the default in `lib/legal.ts`. Regenerate both the homepage and the flyer. Verify the social image separately when changing the artwork.

## Where submissions go

The homepage posts JSON to `https://fleet-mallard-22.convex.site/waitlist`. The first 80 characters of `ref` identify a campaign, with `utm_source` as a fallback. The signup token in session storage lets the same tab amend its signup. A successful live signup unlocks the install choices in local storage. Returning visitors can also open `/#access`.

The form on `/support` posts to `https://fleet-mallard-22.convex.site/contact` through `contact.mjs`. The `topic=delete_account` query selects account deletion. Open requests show on the founder page. Match email addresses case-insensitively, reply by email, then close the request with `npx convex run --prod contact:close '{"id":"…"}'` (`docs/FOUNDER_PAGE.md`). There is no automatic alert.

Both handlers in `convex/http.ts` enforce rate limits, a honeypot and a request limit: 4 KB for `/waitlist`, 16 KB for `/contact`. `LANDING_ORIGIN` accepts a comma-separated list of origins. The default is `*`.

## Publish

Start from the live deployment's files, then replace them with this folder's. Some live files aren't in Git:

- The policies at `/terms/2026-11-22` and `/privacy/2026-11-22`. Copy them byte for byte, and keep a route for each with and without a trailing slash.
- `/assets/favicon.svg` and `/assets/apple-touch-icon.png`, which older policy and support pages load.

Upload the public HTML with its directories, stylesheets, `contact.mjs`, `sw.js`, fonts with their licenses, referenced assets, both flyer files, `robots.txt` and `sitemap.xml`. Leave out tests, scripts, docs and dotfiles.

Keep the previous release's clips, posters, fonts and `assets/demo/` scripts on the live site, because phones that saved the old page still ask for them.

Keep the `immutable` cache header on `/assets/exercises/(.*)`, `/assets/demo/(.*)` and on hashed fonts, with a route on `^/fonts/[^/]+\.[0-9a-f]{16}\.woff2$` before `handle: filesystem`. Never give `sw.js` or `index.html` a long cache.

Publish new policy pages and check their URLs before releasing an app that records that revision. Keep the line about approximate location in the privacy policy until older app versions are retired and the PostHog settings are checked.

## Domains and rollback

| Domain | Old address on the same Vercel project, sends a 307 to the domain |
| --- | --- |
| `asrafit.app` | `wanderfit-beta.vercel.app` |
| `app.asrafit.app` | `wanderfit-web-beta.vercel.app` |

- **Undo a redirect:** clear the redirect target and status on the old address in its Vercel project. Leave both addresses attached, then check that each answers directly. The two redirects are independent.
- **Undo a release:** for the web app, pause releases first ("Rolling back" in [`docs/BUILDS.md`](../docs/BUILDS.md#what-a-merge-ships)), or the hourly run ships main again. Then promote the previous deployment on the same project. The landing page needs no pause. Sessions and drafts belong to one address, so people may have to sign in again if the address changes.
- **Renewal:** Vercel registered `asrafit.app` on December 17, 2026 with auto-renew off. Renew it before December 17, 2027. Vercel also asked for the registrant email to be confirmed by December 31, 2026.
- **Old names that stay:** the Vercel projects, bundle and package IDs, the `wanderfit` URL scheme with its `wanderfit://oauth` callback, the EAS project, and draft keys. Installed apps, sign-in and saved drafts depend on them.
- **An older flyer** pointed at `wanderfit.app`, which these redirects can't forward.

## Local checks

```sh
node landing/scripts/sync-homepage.mjs --check
bun run test -- landing/ lib/__tests__/appName.test.ts lib/__tests__/legal.test.ts
bun run test -- convex/__tests__/waitlist.test.ts convex/__tests__/contact.test.ts
maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/beta-signup.yaml
maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/workout-demo.yaml
```

Keep the local server running for Maestro. The unit tests mock form requests and do not need a server.
