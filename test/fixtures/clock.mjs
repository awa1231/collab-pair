// Preloaded with `node --import test/fixtures/clock.mjs hub.js`.
// Makes Date.now() read a test-controlled offset from a file so the hub's
// 15-minute TTL can be exercised without waiting 15 minutes or editing hub.js.

import { readFileSync } from 'node:fs'

const file = process.env.COLLAB_TEST_CLOCK_FILE
const realNow = Date.now

Date.now = () => {
  let offset = 0
  if (file !== undefined) {
    try {
      const parsed = Number(readFileSync(file, 'utf8').trim())
      if (Number.isFinite(parsed)) offset = parsed
    } catch {
      // file missing while the test sets up: offset 0
    }
  }
  return realNow() + offset
}
