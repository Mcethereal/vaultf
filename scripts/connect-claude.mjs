#!/usr/bin/env node
// Kept so older docs and shortcuts still work: same as `connect-agent.mjs claude-desktop`.
process.argv.splice(2, 0, 'claude-desktop');
await import('./connect-agent.mjs');
