// Shares the test files between CI shards by how long they take. Jest's own
// `--shard` goes by a hash of the path, which put most of the slow files in one shard.
import { createRequire } from 'node:module'
import path from 'node:path'
import { SLOW_JEST_FILES, root, splitFiles } from '../scripts/ci/run-bun-tests.mjs'

// Required, because importing it gives `undefined` under Bun, where ci.test.mjs runs
const { default: Sequencer } = createRequire(import.meta.url)('@jest/test-sequencer')
/** What a file takes that isn't in SLOW_JEST_FILES. */
const FILE_SECONDS = 1
const nameOf = (test) => path.relative(root, test.path).split(path.sep).join('/')
const secondsOf = (test) => SLOW_JEST_FILES[nameOf(test)] ?? FILE_SECONDS

export default class TimedSequencer extends Sequencer {
  shard(tests, { shardIndex, shardCount }) {
    // Every shard has to deal out the same way, whatever order the files were found in
    const names = tests.map(nameOf).sort()
    const mine = new Set(
      splitFiles(names, shardCount, SLOW_JEST_FILES, FILE_SECONDS)[shardIndex - 1]
    )
    return tests.filter((test) => mine.has(nameOf(test)))
  }

  /** Slowest first, so that none of them is left running alone at the end. What failed last time still leads. */
  sort(tests) {
    return super
      .sort(tests)
      .toSorted((a, b) => this.hasFailed(b) - this.hasFailed(a) || secondsOf(b) - secondsOf(a))
  }
}
