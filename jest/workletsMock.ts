/** react-native-worklets in screen tests, where there is one thread. */
export const scheduleOnRN = <A extends unknown[]>(fn: (...args: A) => void, ...args: A) =>
  fn(...args)
