# AsraFit beta site

The static landing site and the Expo web app have separate Vercel projects. Their target addresses are [asrafit-beta.vercel.app](https://asrafit-beta.vercel.app/) and [asrafit-web-beta.vercel.app](https://asrafit-web-beta.vercel.app/). The repository does not assign these aliases. See the [cutover and rollback guide](../docs/ASRAFIT_BETA_CUTOVER.md) before changing production, sharing a link or printing the flyer.

Merging here doesn't deploy. The live page was last released from a separate package, with the same exercise clips as this folder but older signup and policy text.

## Preview locally

From the repository root, run `python3 -m http.server 4174 --directory landing`.

- Open [the signup preview](http://localhost:4174/?preview=1&ref=gym-flyer), choose **Get beta access**, select a role and enter a test email. Choose a pricing preference and press **Continue**. The three choices lead to the web app, TestFlight and the Android APK.
- Open [the support preview](http://localhost:4174/support/?preview=1&topic=delete_account) to try the account deletion request. **Support preview only works on localhost or loopback.** A hosted support form sends a real request even with `?preview=1`.
- The homepage skips signup on HTTP, inside a frame, or with `?preview=1` or the older `?motion-lab=1` flag. A top-level HTTPS preview without those flags can submit to the production endpoint.

## Maintain the release

`index.html` contains the deployed ASRAFIT workout demo, planner, chalkboard mode, signup dialog, policy dialogs and installation links. It embeds Barlow and Archivo and references the two themes of exercise videos in `assets/exercises/`. Keep both font licenses. The standalone policy and support pages use `styles.css`, `legal.css` and the Archivo font. `config.mjs` and `qr.mjs` feed the two scripts below and aren't loaded by any page. Keep only files a page, a script or the printed flyer uses.

- Change install destinations in `config.mjs`. Keep the existing TestFlight invite and APK until a replacement is available.
- Edit policies in `privacy/`, `terms/`, `refunds/` and `delete-account/`. The product is AsraFit. WanderFit remains the operator under the pilot terms and privacy policy. These drafts still need attorney review. Keep the original documents at `/terms` and `/privacy` for older apps that save version `2026-12-16`. Each revision needs a new pair of directories under `terms/<version>/` and `privacy/<version>/`. Preserve published copies. Update both version lines, their cross-links, the site navigation, the links above the original documents, the sitemap, `policyVersion` in the sync script and `LEGAL_VERSIONS.termsVersion` in `lib/legal.ts`. Publish and check both new URLs before releasing an app that records that revision.
- Run `node landing/scripts/sync-homepage.mjs` to refresh the embedded policies, links and the desktop QR code. The code opens `https://asrafit-beta.vercel.app/#access` on the phone with its platform first, without submitting signup details. Commit the generated homepage. The static host needs no build step.
- Run `node landing/scripts/generate-flyer-qr.mjs` to refresh **both** `assets/flyer-qr.svg` and `assets/flyer-qr.png`. They encode `https://asrafit-beta.vercel.app/?ref=gym-flyer`. The optional arguments are the landing origin and campaign name, in that order. The generator uses the repo's `pngjs` development dependency.
- Update the canonical and Open Graph URLs, sitemap, robots file, app default and deployment references together when changing the landing origin.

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
