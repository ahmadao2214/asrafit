/**
 * The committed exercise motions, base64 (decode with base64ToBytes + decodeMotion from
 * lib/exerciseFigure/motion). Import them from here: a bare `./goblet.wfm` specifier
 * resolves to the binary file in Metro and Jest, so the modules are required by their
 * full `.wfm.ts` name.
 */
export const MOTION_BASE64: Record<string, string> = {
  goblet: require('./goblet.wfm.ts').default,
  lunge: require('./lunge.wfm.ts').default,
  rdl: require('./rdl.wfm.ts').default,
  plank: require('./plank.wfm.ts').default,
  wgs: require('./wgs.wfm.ts').default,
}
