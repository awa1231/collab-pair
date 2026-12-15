// Entry point so the documented command `node --test test/` keeps working on
// both Node 20 and Node 24: Node 24 resolves a directory argument through its
// package.json "main" (it no longer expands the directory itself), while
// Node 20 discovers *.test.mjs below test/ on its own. Importing the test
// files here makes the Node 24 path run exactly the same suite.

import './hub.test.mjs'
import './sync.test.mjs'
import './plugin.test.mjs'
import './version.test.mjs'
import './client-contract.test.mjs'
import './pair.test.mjs'
import './pair-integration.test.mjs'
import './stage.test.mjs'
import './ntfy-optional.test.mjs'
import './ntfy-backoff.test.mjs'
import './share.test.mjs'
import './share-remote.test.mjs'
import './skill-install.test.mjs'
