/**
 * Settles the laundry on the General Fitness treadmill (History empty) and writes it to
 * lib/historyToys/laundryAtRest.ts. Run it after changing the cloth or the laundry:
 *   bun scripts/history-toys/bake-laundry.ts
 */
import { writeFileSync } from 'node:fs'
import { makeLaundry } from '../../lib/historyToys/scenes/generalFitness'
import { settledLaundry } from '../../lib/historyToys/settleLaundry'

const settled = settledLaundry(makeLaundry())
const lines = Object.entries(settled).map(([name, points]) => {
  const tenths = Int16Array.from(points, (metres) => Math.round(metres * 10_000))
  return `  ${name}:\n    '${Buffer.from(tenths.buffer).toString('base64')}',`
})
writeFileSync(
  new URL('../../lib/historyToys/laundryAtRest.ts', import.meta.url),
  `/** Made by scripts/history-toys/bake-laundry.ts. Don't edit it by hand. */
export const LAUNDRY_AT_REST = {
${lines.join('\n')}
}
`
)
