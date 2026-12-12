## What and why

<!-- One or two sentences. Link the issue if there is one. -->

## Checklist

- [ ] `npm test` and `npm run lint` pass
- [ ] No real credentials, vault files or `.env` committed
- [ ] Any new code path that reads a secret writes to the audit log first
- [ ] New MCP tools or routes are documented in `README.md` (and the Docs page)
- [ ] `.bat` files stay ASCII + CRLF (`node scripts/check-bat.mjs`)
- [ ] Code graph refreshed: `graphify update .`
- [ ] UI changes: screenshot in light and dark mode
