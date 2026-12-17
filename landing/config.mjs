// Public destinations for the static page and printable flyer.
// Run node landing/scripts/sync-homepage.mjs after changing a channel.
export const ACCESS_CONFIG = {
  landingUrl: 'https://wanderfit-beta.vercel.app',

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
      url: 'https://wanderfit-web-beta.vercel.app/',
    },
    android: {
      icon: 'android',
      name: 'Download for Android',
      hint: 'Preview APK · 109 MB',
      // EAS preview build 8 (main 115eb9c, 2026-11-24). Replace it after each new Android preview build.
      url: 'https://expo.dev/artifacts/eas/cqHwNxYbh3F75mEGxjFcihrRyGuuOCdYb44OX9eLNTY.apk',
    },
  },
}
