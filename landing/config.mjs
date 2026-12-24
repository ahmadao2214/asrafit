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
      hint: 'Preview APK · 245 MB',
      // EAS preview build 16 (2970efbed, 2026-12-24, Ember icon). Builds before 14 can't sign in. Replace it after each new Android preview build.
      url: 'https://expo.dev/artifacts/eas/nENbgdPX_4DSzAKre1TVBWXB2ev5HsnSPNLkHoC_92s.apk',
    },
  },
}
