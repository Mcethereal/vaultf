/**
 * VaultF MCP stdio transport entry point.
 * Usage in mcp.json:
 *   "command": "node",
 *   "args": ["D:\\Vault_F\\dist\\mcp\\stdio.js"]
 */

import 'dotenv/config';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { buildMcpServer } from './server.js';
import { getDb } from '../server/db.js';

// Ensure DB is open before handling any requests
getDb();

const server = buildMcpServer();
const transport = new StdioServerTransport();
await server.connect(transport);
