/**
 * MCP over HTTP, served by the VaultF API process.
 *
 * The derived key only ever lives in the API server's memory, so MCP tools
 * must run inside that process. Agents reach them either directly
 * (Streamable HTTP at http://127.0.0.1:<PORT>/mcp) or through the stdio
 * bridge in stdio.ts, which forwards to this endpoint.
 *
 * Stateless: every POST gets a fresh McpServer. Auth is per tool call
 * (scoped_token), exactly as before.
 */

import type { Express, Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildMcpServer } from './server.js';

export function mountMcpHttp(app: Express): void {
  app.post('/mcp', async (req: Request, res: Response) => {
    const server = buildMcpServer({ readLocalSession: false });
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true }) // no sessionIdGenerator = stateless;
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
      }
    }
  });

  const notAllowed = (_req: Request, res: Response) => {
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
  };
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}
