// What `react-native-reanimated/mock` is in screen tests. expo-router/testing-library puts the
// package's own mock in place of jest/reanimatedMock.tsx, but that one needs the native runtime
// and comes out empty, so this gives it ours. requireActual: the plain path is the one being mocked.
module.exports = jest.requireActual('./reanimatedMock')
