# Exercise figure: the local dev build

The runtime exercise figure draws with WebGPU through
[`react-native-webgpu`](https://wcandillon.github.io/react-native-webgpu/).
That is a native module, so the figure needs a dev build. Expo Go still loads
the rest of the app; workout screens show no figure there.

## Make and run the dev build (iOS Simulator, local Xcode only)

Never use EAS for this: the iOS build budget is in `docs/BUILDS.md`.

```bash
bun install
npx expo prebuild -p ios --no-install          # ios/ is git-ignored
cd ios && LANG=en_US.UTF-8 pod install && cd ..  # pod install fails without a UTF-8 locale
cd ios && LANG=en_US.UTF-8 xcodebuild -workspace AsraFit.xcworkspace -scheme AsraFit \
  -configuration Debug -sdk iphonesimulator \
  -destination 'id=<simulator udid>' -derivedDataPath build -quiet && cd ..
xcrun simctl install <simulator udid> ios/build/Build/Products/Debug-iphonesimulator/AsraFit.app
npx expo start --dev-client --port 8089        # never with CI=1: that turns off file watching
```

Then open the app with the T3 device tools:
`agent-device open com.offseason.asrafit --relaunch --metro-port 8089`.

- The first build took about 12 minutes on this Mac and uses about 4 GB in
  `ios/build` (5.2 GB for all of `ios/`). Prebuild downloads Dawn into
  `~/Library/Caches/react-native-skia` (52 MB).
- The dev launcher reopens the last server it used. If the app shows another
  branch's screens, open the dev menu (the gear), choose "Go home" and enter
  `http://127.0.0.1:8089`.

## The dev screen

`app/dev/exercise-figure.tsx` (route `/dev/exercise-figure`) shows the figure
at exercise-card size (330 pt square), with every motion, switches for sport, board
and athlete, drag to turn the camera, and a readout: frames per second, average and worst frame interval over the last
120 frames, and the submit-to-done time per frame (`onSubmittedWorkDone`).

- It is outside the route groups, so no auth guard applies. Release builds send
  it to the root (`if (!__DEV__) return <Redirect href="/" />`).
- The deep link is `wanderfit://dev/exercise-figure`, but on a simulator with
  another AsraFit build installed (for example `com.offseason.asrafit.bakeoff`),
  iOS may hand the link to that app: every scheme is shared. A JS debugger
  attached through Metro can always navigate:
  `__r(<id of expo-router/build/imperative-api.js>).router.push('/dev/exercise-figure')`.

## What changed for the simulator self-check

- Expo Go (`exp://…`) still works for every journey, without the figure.
- To see the figure itself, use the dev build above, not Expo Go.
- `app.json` adds the `react-native-webgpu` config plugin. It turns off Metal API
  Validation in the Xcode scheme (needed on the simulator) and raises Android's
  `minSdkVersion` to 26.

## Notes

- **Sampling in the loop.** Inside a non-uniform loop use `textureSampleLevel`
  (explicit LOD), not `textureSample`.
- **Backpressure.** The host never has more than one frame in flight. Without
  that, a GPU slower than the display queues frames without limit; on the iOS
  Simulator this froze the whole UI, including screenshots and taps.
- **Pausing.** The loop pauses when the screen loses focus (Expo Router's
  `useIsFocused`) or the app leaves the foreground, and the animation clock
  pauses with it. Expo Router ships its own React Navigation copy: the
  `NavigationContext` from `@react-navigation/native` is always empty there.
