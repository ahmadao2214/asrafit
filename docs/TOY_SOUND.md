# Sound in the toys

The scenes on History empty, and the streak on Today, make sound when they are played with. The code
is in `lib/toySound/`.

**Where it can be heard today:** in a browser. The iPhone and Android apps are silent until they are
built with an audio module (below).

## How it works

1. A scene says what hit what, and how fast: `host.hit('leather', speed, size)`. Speed is in metres
   a second, from the scene's own physics. `size` is 1 for what the sound was made for; bigger is
   lower and rings longer. A scene never picks a loudness or a pitch.
2. `hearing.ts` decides whether that is heard. Nothing is before the first touch, nor later than
   5 seconds after the finger lifts. The same sound at most four times in a row and then about seven
   a second, so a rolling ball doesn't rattle. No more than four sounds start together. Touches that
   follow each other quickly climb in pitch.
3. `sounds.ts` turns it into short bursts of filtered noise and tones, as plain numbers. There are
   no recordings.
4. `playVoices.ts` puts those on a Web Audio graph, and `speaker.ts` owns the one audio context.

The streak's toy on Today goes through the same three files. Its ball, or what its athlete lands on,
has one sound per sport in `lib/streakPicture/toy/sounds.ts`; the General Fitness sofa has one thud.
The pictures at the end of a workout are silent.

To give a new scene sound, call `host.hit` where its physics already knows about a contact. Add a
sound to `RECIPES` only when none of the 20 materials fits.

## Rules

- On by default, and only ever the result of a touch. The audio isn't even opened before one.
- It stops on another screen, in the background, and when the scene is taken away.
- It never stops or turns down the athlete's own music.
- It follows the phone's silent switch where the device lets it. Safari does (`audioSession` is
  `ambient`). Chrome on Android gives a page no way to know, so the media volume decides there.
- Reduce Motion changes nothing: the sound still answers a touch.
- Nothing on screen says there is sound, and there is no switch. If one is ever wanted, it is one
  “Sounds” row in Settings on Profile, never something on the scene.
- Chrome lets a page start its sound only once a finger has lifted on it. So when `/history` is opened
  directly and the first touch is a drag, that drag is silent until the finger lifts.

## The phones

`openAudio.ts` returns null on a phone, so nothing plays. Changing that costs a build of each app, so
it waits for a build that is already due and for Azhar's yes on the cost. Then:

**Library: `react-native-audio-api`** (Software Mansion). Compared in December 2026:

|                    | react-native-audio-api 1.0.3                              | expo-audio 58                                 | Our own small module               |
| ------------------ | --------------------------------------------------------- | --------------------------------------------- | ---------------------------------- |
| Made for           | Web Audio on phones                                       | Playing files                                 | Whatever we write                  |
| This code as it is | Yes: the same nodes                                       | No: every sound becomes a file, with variants | No: a second player to keep        |
| Delay after a tap  | Low: Oboe's low-latency mode on Android, AVAudioEngine    | Higher: a media player per sound              | Low, if written well               |
| React Native 0.88  | Yes, New Architecture                                     | Yes                                           | Yes                                |
| Size               | A native audio engine. FFmpeg is off unless asked for     | Small                                         | Smallest                           |
| Expo's own advice  | Its audio docs point here for sound made while it plays   |                                               |                                    |

Nobody has measured the delay or the added download size in our app. Do both on the first build.

**The change:**

1. Add the package and pin it. Leave its config plugin out, or turn off `iosBackgroundMode`,
   `androidForegroundService` and `androidPermissions`: by default it asks for background audio.
   `disableStaticExternalLibs` drops the codecs, which we don't use.
2. In `openAudio.ts`, return null unless `TurboModuleRegistry.get('AudioAPIModule')` finds it, and
   only then `require` the package, inside a `try`. Importing it without the native module throws.
   `components/exercise-figure/loadWebGPU.ts` does the same for WebGPU.
3. Before the context opens, set the iOS session to `ambient` with `mixWithOthers`. The package's own
   default is `playback`, which ignores the silent switch.
4. Android plays it as media, which ringer silent and vibrate don't mute. Read the ringer mode in a
   few lines of a local Expo module in the same build, and stay silent unless it is on normal.
5. Check on a real phone of each kind: silent switch, music playing underneath, a call, headphones.

**Builds and updates** (rules in `docs/BUILDS.md`):

- The code as it is now has no native part, so it can go out over the air. Installed apps stay
  silent and nothing breaks.
- Adding the package moves the fingerprint. The web gets it at once. Installed apps keep the last
  update they have and get no more until their owner installs the new build, so it can't reach a
  build without the module and crash it. Merge it with a build that is already due, because every
  update to phones waits for that build.

## How loud

Every sound was rendered offline, alone and in all 29 scenes played by a scripted finger, and
measured through a filter that keeps about what a phone's speaker does (above 400 Hz). `LEVEL` in
`sounds.ts` evens them out: the loudest tenth of a second of each scene is between −18 and −25 dB,
nothing clips, and one hit lasts between 0.05 and 0.3 seconds. After changing a recipe, listen on a
phone: earbuds and laptop speakers hide a sound that is all bass.
