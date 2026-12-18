# AsraFit beta site

[The landing page](https://asrafit.app/) and [the web app](https://app.asrafit.app/) use separate Vercel projects. Each old Vercel address now redirects to the matching AsraFit domain. See the [verification and rollback steps](../docs/ASRAFIT_BETA_CUTOVER.md).

Merging here doesn't deploy. The December 17 release included the signup and policy pages from this folder. Preserve the live-only November 22 policy archives and legacy asset paths on future releases. See the [release record](../docs/ASRAFIT_BETA_CUTOVER.md#landing-release-on-december-17-2026).

## Preview locally

From the repository root, run `python3 -m http.server 4174 --directory landing`.

- Open [the signup preview](http://localhost:4174/?preview=1&ref=gym-flyer), choose **Get beta access**, select a role and enter a test email. Choose a pricing preference and press **Continue**. The three choices lead to the web app, TestFlight and the Android APK.
- Open [the support preview](http://localhost:4174/support/?preview=1&topic=delete_account) to try the account deletion request. **Support preview only works on localhost or loopback.** A hosted support form sends a real request even with `?preview=1`.
- The homepage skips signup on HTTP, inside a frame, or with `?preview=1` or the older `?motion-lab=1` flag. A top-level HTTPS preview without those flags can submit to the production endpoint.

## Maintain the release

`index.html` contains the deployed ASRAFIT workout demo, planner, chalkboard mode, signup dialog, policy dialogs and installation links. It loads Barlow and Archivo from `fonts/` and the exercise videos and posters from `assets/exercises/`. Don't paste files into the page as `data:` text: phones re-download text inside the page on every visit, and `speed.test.mjs` fails above 1 KB. Keep both font licenses. The standalone policy and support pages use `styles.css`, `legal.css` and the Archivo font. `config.mjs` and `qr.mjs` feed the two scripts below and aren't loaded by any page. Keep only files a page, a script or the printed flyer uses.

- `sports` in `index.html` sets the order and training category of the demo sports. Match the categories in `convex/seedData.ts`. `womensSports` picks the athlete for a sport. `frames` holds the men's clips and `womensFrames` the women's. Clips and posters in `assets/exercises/` are named after the first 16 characters of their SHA-256 hash.
- The homepage fonts are cut down to the characters the page uses, and named after their hash like the clips. To change the page's text to use a new character, cut both fonts again from the full files and rename them, or the character falls back to Arial.
- `sw.js` opens the homepage on a second visit from the phone, then fetches a fresh copy for the next visit. So a release shows on the second visit after it goes live. It keeps hashed fonts and posters, and leaves clips, policy pages and the forms to the network. It doesn't run on localhost, so local edits show on reload. To change what it keeps, bump the cache names in it. To switch it off, publish a `sw.js` that only calls `self.registration.unregister()`.
- Pickleball's demo is ready but hidden until the app offers the sport ([#336](https://github.com/ahmadao2214/asrafit/issues/336)). To show it, add `"Pickleball":3` after Badminton in `sports`, change the FAQ count from nine to ten and update the two matching tests. The embedded summary board needs Pickleball's colors too. Until then it falls back to Basketball's.
- Change install destinations in `config.mjs`. Keep the existing TestFlight invite and APK until a replacement is available.
- Edit policies in `privacy/`, `terms/`, `refunds/` and `delete-account/`. The product is AsraFit. WanderFit remains the operator under the pilot terms and privacy policy. These drafts still need attorney review. Keep the original documents at `/terms` and `/privacy` for older apps that save version `2026-12-16`. Each revision needs a new pair of directories under `terms/<version>/` and `privacy/<version>/`. Preserve published copies. Update both version lines, their cross-links, the site navigation, the links above the original documents, the sitemap, `policyVersion` in the sync script and `LEGAL_VERSIONS.termsVersion` in `lib/legal.ts`. Publish and check both new URLs before releasing an app that records that revision.
- Run `node scripts/brand-assets/build.mjs --check` to verify the native artwork. Run `node landing/scripts/sync-homepage.mjs` to copy the app, favicon and touch icons and refresh the inline marks, metadata, sitemap, robots file, embedded policies, links and desktop QR code. The code opens `https://asrafit.app/#access` on the phone with its platform first, without submitting signup details. Commit the generated homepage. The static host needs no build step.
- Run `node landing/scripts/generate-flyer-qr.mjs` to refresh **both** `assets/flyer-qr.svg` and `assets/flyer-qr.png`. They encode `https://asrafit.app/?ref=gym-flyer`. The optional arguments are the landing origin and campaign name, in that order. The generator uses the repo's `pngjs` development dependency.
- Change the landing origin and web channel together with the default in `lib/legal.ts`. Regenerate both the homepage and the flyer. Verify the social image separately when changing the artwork.

## Where submissions go

The homepage posts JSON to `https://fleet-mallard-22.convex.site/waitlist`. The first 80 characters of `ref` identify a campaign, with `utm_source` as a fallback. The signup token in session storage lets the same tab amend its signup. A successful live signup unlocks the install choices in local storage. Returning visitors can also open `/#access`.

The form on `/support` posts to `https://fleet-mallard-22.convex.site/contact` through `contact.mjs`. The `topic=delete_account` query selects account deletion. Requests appear in `contact_requests` with status `open`. Check the Convex dashboard, match email addresses case-insensitively, reply by email and mark the request `done`. There is no automatic alert.

Both handlers in `convex/http.ts` enforce a 4 KB request limit, rate limits and a honeypot. `LANDING_ORIGIN` accepts a comma-separated list of origins. The default is `*`.

## Local checks

```sh
node landing/scripts/sync-homepage.mjs --check
bun run test -- landing/ lib/__tests__/appName.test.ts lib/__tests__/legal.test.ts
bun run test -- convex/__tests__/waitlist.test.ts convex/__tests__/contact.test.ts
maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/beta-signup.yaml
maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/workout-demo.yaml
```

Keep the local server running for Maestro. The unit tests mock form requests and do not need a server.
