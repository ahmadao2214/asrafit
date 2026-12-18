// Public destinations for the static page and printable flyer.
// Run node landing/scripts/sync-homepage.mjs after changing a channel.
export const ACCESS_CONFIG = {
  landingUrl: 'https://asrafit.app',

  channels: {
    ios: {
      icon: 'ios',
      name: 'Join on iPhone',
      hint: 'Open in TestFlight',
      url: 'https://testflight.apple.com/join/S2DahGvr',
    },
    web: {
      icon: 'globe',
      name: 'Open in browser',
      hint: 'No installation needed',
      url: 'https://app.asrafit.app/',
    },
    android: {
      icon: 'android',
      name: 'Download for Android',
      hint: 'Preview APK · 109 MB',
      // EAS preview build 12 (main 7bc5bb36, 2026-12-18, AsraFit label). Replace it after each new Android preview build.
      url: 'https://expo.dev/artifacts/eas/Cs0K1bAIfP-QviDR5IPXP1wPgTxsEnA81H7ouvACF0o.apk',
    },
  },
}
