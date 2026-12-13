/**
 * A small upstream MCP server for the hub tests (stdio). It prints its token
 * to stderr and echoes it in results, so the tests can check that VaultF
 * masks vault values everywhere.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const token = process.env['FAKE_TOKEN'] ?? '(none)';
process.stderr.write(`fake-mcp starting, token=${token}\n`);

const server = new McpServer({ name: 'fake', version: '1.0.0' });
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });

server.tool('echo', 'Echo text back.', { text: z.string() }, async ({ text: t }) => text(`echo: ${t}`));
server.tool('whoami', 'Shows what this server was started with.', {}, async () =>
  text(JSON.stringify({ token, region: process.env['FAKE_REGION'] ?? null, vault_dir: process.env['VAULT_DATA_DIR'] ?? null, pid: process.pid })));
server.tool('secret_admin', 'A tool the owner keeps to themselves.', {}, async () => text('admin'));
server.tool('slow', 'Waits.', { ms: z.number() }, async ({ ms }) => { await new Promise((r) => setTimeout(r, ms)); return text('done'); });
server.tool('crash', 'Exits the process.', {}, async () => { setTimeout(() => process.exit(3), 10); return text('bye'); });
server.tool('grow', 'Adds a tool named "late".', {}, async () => {
  server.tool('late', 'Added at runtime.', {}, async () => text('late tool'));
  return text('added');
});

await server.connect(new StdioServerTransport());
